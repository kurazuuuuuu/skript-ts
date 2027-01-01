/**
 * Capability manifest: what a script can do outside its own
 * variables, read statically from its AST. It exists so a deployer
 * (koma's lock / audit step) can review commands, permissions,
 * outbound connections, environment variables, databases, console
 * commands and extensions before a script goes live, without
 * reading the program.
 *
 * Values computed at runtime cannot be known statically; they are
 * reported as null ("dynamic") rather than guessed. A URL whose
 * leading literal text fixes scheme and host still reports that
 * origin.
 */
import type { Expr, Script } from "./ast.js";
import { isEngineOnlyScript, toIr } from "./ir.js";
import { callText } from "./plugin-api.js";

/** An outbound target. `url` is the full literal URL, `origin` scheme://host[:port]; each null when not static. */
export interface NetworkTarget {
  url: string | null;
  origin: string | null;
}

/** One declared command. */
export interface CommandCapability {
  name: string;
  permission?: string;
  aliases?: readonly string[];
  executableBy?: string;
}

/** The capabilities of one script. Every list is sorted and de-duplicated. */
export interface ScriptCapabilities {
  /** True when the script has no .sk form (engine builtins or extensions without sk). */
  engineOnly: boolean;
  /** Core event kinds and extension event ids the script handles. */
  events: string[];
  commands: CommandCapability[];
  /** Permission names checked with hasPermission(). */
  permissionsChecked: string[];
  /** Console commands the script runs with full console rights; null = built at runtime. */
  consoleCommands: (string | null)[];
  http: NetworkTarget[];
  /** WebSockets the script connects or sends to; a null URL also stands for the connection of another script. */
  websocket: NetworkTarget[];
  /** Resource packs sent to players: their URL targets. */
  resourcePacks: NetworkTarget[];
  /** Cloudflare handles used, by service. */
  cloudflare: { d1: string[]; r2: string[] };
  /** Environment variables read with env(); null = name built at runtime. */
  env: (string | null)[];
  /** Database data sources as scheme://host (credentials and paths dropped); null = built at runtime, or not in this script. */
  databases: (string | null)[];
  /** Whether the script reads / writes files under the engine files root. */
  files: { read: boolean; write: boolean };
  /** PlaceholderAPI prefixes the script serves, and whether it evaluates placeholders. */
  placeholders: { serves: string[]; evaluates: boolean };
  /** Extension namespaces and versions (the IR `extensions` record). */
  extensions: Record<string, string>;
  /** What is called in other plugins (definePluginApi), by namespace; left out when nothing is. */
  pluginApis?: Record<string, PluginApiCapability>;
}

/** What a script calls in one plugin API. */
export interface PluginApiCapability {
  plugin: string;
  /** The service or class it calls; null = the plugin's main class. */
  type: string | null;
  calls: string[];
}

/** What a world definition (defineWorld) can do. */
export interface WorldCapabilities {
  /** Always true: `skript-ts world` needs the engine; there is no .sk form. */
  engineOnly: true;
  /** The Minecraft world whose blocks its migrations rewrite. */
  world: string;
}

/** The manifest the build writes next to the IR files. */
export interface CapabilityManifest {
  version: 1;
  /** Per script, keyed by the IR file path relative to the scripts folder. */
  scripts: Record<string, ScriptCapabilities>;
  /** World definitions, keyed by source path relative to the source folder; left out when there are none. */
  worlds?: Record<string, WorldCapabilities>;
}

/** The text of an expression when it is fully literal, else null. */
function literalText(e: unknown): string | null {
  if (typeof e !== "object" || e === null) return null;
  const node = e as Expr;
  if (node.kind === "string") return node.value;
  if (node.kind === "format") {
    let out = "";
    for (const part of node.parts) {
      if (typeof part === "string") out += part;
      else {
        const t = literalText(part);
        if (t === null) return null;
        out += t;
      }
    }
    return out;
  }
  return null;
}

/** The literal text an expression starts with ("" when none). */
function literalPrefix(e: unknown): string {
  if (typeof e !== "object" || e === null) return "";
  const node = e as Expr;
  if (node.kind === "string") return node.value;
  if (node.kind === "format") {
    let out = "";
    for (const part of node.parts) {
      if (typeof part === "string") {
        out += part;
        continue;
      }
      const t = literalText(part);
      if (t === null) return out;
      out += t;
    }
    return out;
  }
  return "";
}

/** scheme://host[:port] when the leading literal text fixes it (the host must be followed by "/", "?", "#" or the end). */
function originOf(prefix: string, complete: boolean): string | null {
  const m = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/(?:[^@/?#]*@)?([^/?#]*)([/?#]|$)/.exec(prefix);
  if (m === null) return null;
  const terminated = m[3] !== "" || complete;
  if (!terminated || m[2] === "") return null;
  return `${(m[1] as string).toLowerCase()}://${(m[2] as string).toLowerCase()}`;
}

function target(e: unknown): NetworkTarget {
  const url = literalText(e);
  return { url, origin: originOf(url ?? literalPrefix(e), url !== null) };
}

/** A data source URL reduced to scheme://host, or "sqlite" for file databases. */
function databaseOf(e: unknown): string | null {
  const url = literalText(e);
  if (url === null) {
    const origin = originOf(literalPrefix(e), false);
    return origin;
  }
  if (url.startsWith("sqlite:")) return "sqlite";
  return originOf(url, true);
}

function isDataSource(e: unknown): boolean {
  return (e as { id?: unknown } | undefined)?.id === "skript-ts-database:dataSource";
}

/** The same text for the same variable; names and indices have no case. */
function variableKey(variable: unknown): string {
  return JSON.stringify(variable).toLowerCase();
}

function sortUnique<T>(values: Iterable<T>, key: (v: T) => string): T[] {
  const byKey = new Map<string, T>();
  for (const v of values) byKey.set(key(v), v);
  return [...byKey.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, v]) => v);
}

const nullableKey = (v: string | null): string => (v === null ? "\u0000" : `\u0001${v}`);
const targetKey = (t: NetworkTarget): string => `${t.url ?? ""}\u0000${t.origin ?? ""}`;

// Builtin extension ids (or node kinds) that read or write files.
const FILE_READ_KINDS: ReadonlySet<string> = new Set([
  "skript-ts-files:fileContents",
  "skript-ts-files:fileLine",
  "skript-ts-files:fileLineCount",
  "skript-ts-files:fileExists",
  "skript-ts-cloudflare:cfR2Put",
]);
const FILE_WRITE_KINDS: ReadonlySet<string> = new Set([
  "skript-ts-files:fileCreate",
  "skript-ts-files:dirCreate",
  "skript-ts-files:fileDelete",
  "skript-ts-files:fileWrite",
  "skript-ts-files:fileAppend",
  "skript-ts-http:httpDownload",
  "skript-ts-cloudflare:cfR2Get",
]);
const R2_IDS: ReadonlySet<string> = new Set([
  "skript-ts-cloudflare:cfR2Put",
  "skript-ts-cloudflare:cfR2Get",
  "skript-ts-cloudflare:cfR2Head",
  "skript-ts-cloudflare:cfR2Delete",
  "skript-ts-cloudflare:cfR2List",
  "skript-ts-cloudflare:cfR2Presign",
]);

/** Read the capabilities of one script from its AST. */
export function capabilitiesOf(script: Script): ScriptCapabilities {
  const ir = toIr(script);
  const events = new Set<string>();
  const commands: CommandCapability[] = [];
  const permissions = new Set<string>();
  const consoleCommands: (string | null)[] = [];
  const http: NetworkTarget[] = [];
  const websocket: NetworkTarget[] = [];
  const resourcePacks: NetworkTarget[] = [];
  const wsConnected = new Set<unknown>();
  const wsSentTo = new Set<unknown>();
  const sourceVariables = new Set<string>();
  const otherVariables = new Set<string>();
  const sourcesUsed = new Set<string>();
  const d1 = new Set<string>();
  const r2 = new Set<string>();
  const env: (string | null)[] = [];
  const databases: (string | null)[] = [];
  const files = { read: false, write: false };
  const serves = new Set<string>();
  let evaluates = false;

  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const v of value) walk(v);
      return;
    }
    if (typeof value !== "object" || value === null) return;
    const n = value as Record<string, unknown>;
    switch (n["kind"]) {
      case "event":
        events.add(String(n["event"]));
        break;
      case "extEvent": {
        events.add(String(n["id"]));
        const args = (n["args"] ?? {}) as Record<string, unknown>;
        if (
          n["id"] === "skript-ts-placeholders:placeholderRequest" &&
          Array.isArray(args["prefixes"])
        ) {
          for (const p of args["prefixes"]) serves.add(String(p));
        }
        break;
      }
      case "command": {
        const c: CommandCapability = { name: String(n["name"]) };
        if (typeof n["permission"] === "string") {
          c.permission = n["permission"];
          permissions.add(n["permission"]);
        }
        if (Array.isArray(n["aliases"]) && n["aliases"].length > 0) {
          c.aliases = (n["aliases"] as unknown[]).map(String);
        }
        if (typeof n["executableBy"] === "string") c.executableBy = n["executableBy"];
        commands.push(c);
        break;
      }
      case "hasPermission":
        permissions.add(String(n["permission"]));
        break;
      case "executeConsoleCommand":
        consoleCommands.push(literalText(n["command"]));
        break;
      case "extStmt": {
        // Builtins on the extension mechanism keep their capability
        // under the same name; their arguments sit in `args`.
        const args = (n["args"] ?? {}) as Record<string, unknown>;
        if (n["id"] === "skript-ts-websockets:wsConnect") {
          websocket.push(target(args["url"]));
          wsConnected.add(args["id"]);
        }
        if (n["id"] === "skript-ts-websockets:wsSend") wsSentTo.add(args["id"]);
        if (n["id"] === "skript-ts-database:dbExecute" && !isDataSource(args["datasource"])) {
          sourcesUsed.add(variableKey(args["datasource"]));
        }
        if (n["id"] === "skript-ts-http:httpFetch" || n["id"] === "skript-ts-http:httpDownload") {
          http.push(target(args["url"]));
        }
        if (n["id"] === "skript-ts-cloudflare:cfD1Query") d1.add(String(args["handle"]));
        if (R2_IDS.has(String(n["id"]))) r2.add(String(args["handle"]));
        break;
      }
      case "extExpr": {
        const args = (n["args"] ?? {}) as Record<string, unknown>;
        if (n["id"] === "skript-ts-database:dataSource") databases.push(databaseOf(args["url"]));
        if (n["id"] === "skript-ts-http:env") env.push(literalText(args["name"]));
        if (n["id"] === "skript-ts-placeholders:placeholderValue") evaluates = true;
        break;
      }
      case "setVar":
        (isDataSource(n["value"]) ? sourceVariables : otherVariables).add(
          variableKey(n["variable"]),
        );
        break;
      case "sendResourcePack":
        resourcePacks.push(target(n["url"]));
        break;
      default:
        break;
    }
    const kind = String(n["kind"]);
    const fileKey = typeof n["id"] === "string" ? n["id"] : kind;
    if (FILE_READ_KINDS.has(fileKey)) files.read = true;
    if (FILE_WRITE_KINDS.has(fileKey)) files.write = true;
    for (const v of Object.values(n)) walk(v);
  };
  walk(ir["body"]);
  // Connections and data sources belong to the server, not to the script
  // that opened them: one from elsewhere is a destination unknown here.
  if ([...wsSentTo].some((id) => !wsConnected.has(id))) websocket.push({ url: null, origin: null });
  if ([...sourcesUsed].some((key) => !sourceVariables.has(key) || otherVariables.has(key))) {
    databases.push(null);
  }

  const extensions = ir["extensions"];
  const pluginApis = ir["pluginApis"];
  return {
    engineOnly: isEngineOnlyScript(script),
    events: [...events].sort(),
    commands: sortUnique(commands, (c) => c.name),
    permissionsChecked: [...permissions].sort(),
    consoleCommands: sortUnique(consoleCommands, nullableKey),
    http: sortUnique(http, targetKey),
    websocket: sortUnique(websocket, targetKey),
    resourcePacks: sortUnique(resourcePacks, targetKey),
    cloudflare: { d1: [...d1].sort(), r2: [...r2].sort() },
    env: sortUnique(env, nullableKey),
    databases: sortUnique(databases, nullableKey),
    files,
    placeholders: { serves: [...serves].sort(), evaluates },
    extensions:
      typeof extensions === "object" && extensions !== null
        ? { ...(extensions as Record<string, string>) }
        : {},
    ...(typeof pluginApis === "object" && pluginApis !== null
      ? {
          pluginApis: Object.fromEntries(
            Object.entries(pluginApis as Record<string, Record<string, unknown>>).map(
              ([ns, api]) => [ns, pluginApiOf(api)],
            ),
          ),
        }
      : {}),
  };
}

function pluginApiOf(api: Record<string, unknown>): PluginApiCapability {
  const calls = ["statements", "expressions", "conditions"].flatMap((category) =>
    Object.values((api[category] ?? {}) as Record<string, { call: unknown[] }>).map((c) =>
      callText(c.call),
    ),
  );
  return {
    plugin: String(api["plugin"]),
    type: (api["service"] ?? api["statics"] ?? null) as string | null,
    calls: [...new Set(calls)].sort(),
  };
}

/** Serialize a manifest the way the build writes it. */
export function emitCapabilityManifest(manifest: CapabilityManifest): string {
  return JSON.stringify(manifest, null, 2) + "\n";
}
