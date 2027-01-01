import type { Script } from "./ast.js";
import { ENGINE_ONLY_FILTER_SLOTS, engineOnlyEvents, engineOnlyKinds } from "./emit.js";
import { extensionVersions, isEngineOnlyExtension } from "./extension.js";
import { pluginApiRecord } from "./plugin-api.js";

/**
 * The intermediate representation (IR) consumed by the skript-ts engine
 * jar. It is the script AST serialized as plain JSON: the same
 * kind-tagged node objects the builder API produces, with the
 * TypeScript call-site `loc` fields removed (they are meaningless to
 * the JVM side and would leak local paths into deployed files).
 *
 * One `.ir.json` file is written per source script, mirroring the
 * `.sk` output: `welcome.ts` -> `welcome.sk` + `welcome.ir.json`.
 * The engine loads the IR and executes the v0 subset semantics
 * directly on Paper, without the Skript plugin.
 */
export type IrNode = Record<string, unknown>;

function stripLoc(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripLoc);
  if (typeof value === "object" && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value)) {
      if (key === "loc") continue;
      out[key] = stripLoc(v);
    }
    return out;
  }
  return value;
}

const EXTENSION_KINDS: ReadonlySet<string> = new Set(["extStmt", "extExpr", "extCond", "extEvent"]);

function collectExtensionIds(value: unknown, out: Set<string>): void {
  if (Array.isArray(value)) {
    for (const v of value) collectExtensionIds(v, out);
    return;
  }
  if (typeof value === "object" && value !== null) {
    const rec = value as Record<string, unknown>;
    if (typeof rec["kind"] === "string" && EXTENSION_KINDS.has(rec["kind"])) {
      out.add(String(rec["id"]));
    }
    for (const v of Object.values(rec)) collectExtensionIds(v, out);
  }
}

/**
 * Convert a built Script into its JSON-serializable IR form. A script
 * that uses extensions gets an `extensions` record (namespace ->
 * version, sorted) so the engine can refuse it when a namespace has
 * no registered handler, and one that uses plugin APIs a `pluginApis`
 * record of what to call; a script without either is unchanged.
 */
export function toIr(script: Script): IrNode {
  const ir = stripLoc(script) as IrNode;
  const ids = new Set<string>();
  collectExtensionIds(ir, ids);
  const extensions = extensionVersions(ids);
  const pluginApis = pluginApiRecord(ids);
  return {
    ...ir,
    ...(Object.keys(extensions).length === 0 ? {} : { extensions }),
    ...(Object.keys(pluginApis).length === 0 ? {} : { pluginApis }),
  };
}

/**
 * Node kinds (and event kinds) that exist only in the engine jar:
 * builtin addon features with no `.sk` equivalent that have not yet
 * moved onto the extension mechanism (builtins that have are found
 * by isEngineOnlyExtension). A script containing any of them is engine-only — the
 * build writes its IR but no `.sk`, and Skript-mode deployment skips it.
 */
const ENGINE_ONLY_KINDS: ReadonlySet<string> = engineOnlyKinds();

const ENGINE_ONLY_EVENTS: ReadonlySet<string> = engineOnlyEvents();

function containsEngineOnly(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsEngineOnly);
  if (typeof value === "object" && value !== null) {
    const rec = value as Record<string, unknown>;
    if (typeof rec["kind"] === "string" && ENGINE_ONLY_KINDS.has(rec["kind"])) return true;
    if (
      typeof rec["kind"] === "string" &&
      EXTENSION_KINDS.has(rec["kind"]) &&
      isEngineOnlyExtension(rec["kind"], String(rec["id"]))
    ) {
      return true;
    }
    if (
      rec["kind"] === "event" &&
      typeof rec["event"] === "string" &&
      ENGINE_ONLY_EVENTS.has(rec["event"])
    ) {
      return true;
    }
    const filter = rec["kind"] === "event" ? rec["filter"] : undefined;
    if (typeof filter === "object" && filter !== null) {
      if (ENGINE_ONLY_FILTER_SLOTS.some((slot) => slot in filter)) return true;
    }
    return Object.values(rec).some(containsEngineOnly);
  }
  return false;
}

/** True when the script uses engine-builtin features and has no `.sk` form. */
export function isEngineOnlyScript(script: Script): boolean {
  return containsEngineOnly(toIr(script));
}

/** Serialize a Script to the exact IR JSON text written to `.ir.json` files. No indentation: the engine parses it, and baked data (e.g. particle points) should stay small. */
export function emitIr(script: Script): string {
  return JSON.stringify(toIr(script)) + "\n";
}
