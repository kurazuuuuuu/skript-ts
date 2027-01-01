/**
 * Plugin APIs: calling the public Java API of another plugin from a
 * script, without writing Java (docs/reference/plugin-apis.md).
 *
 * definePluginApi is defineExtension (src/extension.ts) with handlers the
 * engine makes itself: the builders and the IR nodes are the same, and the
 * IR root's `pluginApis` record says which method each construct calls.
 * The engine looks the methods up when it loads the script.
 */
import type { Cond } from "./ast.js";
import type {
  AnyConditionDef,
  AnyExpressionDef,
  AnyStatementDef,
  Extension,
  ExtExprArgType,
} from "./extension.js";
import { definePluginConstructs, isPluginApiId } from "./extension.js";

/** What a plugin's method can take and return. */
export type PluginValueType = Exclude<ExtExprArgType, "any">;

interface PluginConstruct {
  /** In the order that reads well; `call` says which goes where. */
  args?: Readonly<Record<string, PluginValueType>>;
  /**
   * The Java call, such as `"withdrawPlayer($player, $amount).transactionSuccess()"`:
   * methods and fields joined with ".", whose arguments are `$name`, `$name:int`
   * (the Java type, where methods differ only in it), null, true, false, a number or 'text'.
   */
  call: string;
  doc?: string;
}

/** A call for its effect; what it returns is ignored. */
export type PluginStatementDef = PluginConstruct;

/** A call for its value. */
export interface PluginExpressionDef extends PluginConstruct {
  returns: PluginValueType;
}

/** A call that returns a boolean. Without a value it is false. */
export type PluginConditionDef = PluginConstruct;

/** The definition passed to definePluginApi. */
export interface PluginApiDef<
  S extends Record<string, PluginStatementDef>,
  E extends Record<string, PluginExpressionDef>,
  C extends Record<string, PluginConditionDef>,
> {
  /** Lower-case letters, digits, "-" and "_", starting with a letter; no other extension may have it. */
  namespace: string;
  /** The plugin's name, as /plugins shows it. Only classes of its own jar can be used. */
  plugin: string;
  /** Call the service of this type that a plugin registered with Bukkit's ServicesManager. */
  service?: string;
  /** Call the static methods of this class. Without `service` and `statics`, the plugin's main class is called. */
  statics?: string;
  statements?: S;
  expressions?: E;
  conditions?: C;
}

type Args<D> = D extends { args: infer A } ? A : Record<never, never>;
type Statements<S> = { [K in keyof S]: { args: Args<S[K]> } };
type Expressions<E> = {
  [K in keyof E]: {
    args: Args<E[K]>;
    returns: E[K] extends { returns: infer R extends PluginValueType } ? R : never;
  };
};

/** The builders definePluginApi returns. */
export type PluginApi<S, E, C> = (Statements<S> extends infer SD extends Record<
  string,
  AnyStatementDef
>
  ? Expressions<E> extends infer ED extends Record<string, AnyExpressionDef>
    ? Statements<C> extends infer CD extends Record<string, AnyConditionDef>
      ? Omit<Extension<SD, ED, CD, Record<never, never>>, "version">
      : never
    : never
  : never) & {
  /** Is the plugin there, and for a service, has a plugin registered it? */
  available(): Cond;
};

/** An argument of a call in the IR: an argument of the construct (`as`: the Java type), or a literal. */
type CallArg = { arg: string; as?: string } | { value: string | number | boolean | null };
/** One method (with `args`) or field of a call. */
interface CallStep {
  name: string;
  args?: CallArg[];
}

const CLASS_NAME = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)+$/;
const PLUGIN_NAME = /^[\w. -]+$/;
const VALUE_TYPES: ReadonlySet<string> = new Set<PluginValueType>([
  "player",
  "entity",
  "block",
  "item",
  "location",
  "number",
  "text",
  "boolean",
  "world",
  "timespan",
  "date",
]);

const TOKEN =
  /\s*(?:(?<arg>\$[A-Za-z]\w*(?::[A-Za-z_][\w.]*)?)|(?<text>'(?:[^'\\]|\\['\\])*')|(?<num>-?\d+(?:\.\d+)?)|(?<name>[A-Za-z_$][\w$]*)|(?<mark>[.,()]))\s*/y;

/** Parse a `call`. `fail` gets what is wrong with it. */
function parseCall(
  call: string,
  args: Readonly<Record<string, string>>,
  fail: (problem: string) => never,
): CallStep[] {
  const tokens: { kind: string; text: string }[] = [];
  TOKEN.lastIndex = 0;
  for (let at = 0; at < call.length; at = TOKEN.lastIndex) {
    TOKEN.lastIndex = at;
    const groups = TOKEN.exec(call)?.groups;
    if (groups === undefined) return fail(`cannot read it from "${call.slice(at)}" on`);
    const [kind, text] = Object.entries(groups).find(([, t]) => t !== undefined) as [
      string,
      string,
    ];
    tokens.push({ kind, text });
  }
  let i = 0;
  const next = (): { kind: string; text: string } =>
    tokens[i++] ?? { kind: "end", text: "the end" };
  const taken = (mark: string): boolean => {
    if (tokens[i]?.kind !== "mark" || tokens[i]?.text !== mark) return false;
    i++;
    return true;
  };
  const readArg = (): CallArg => {
    const { kind, text } = next();
    if (kind === "arg") {
      const [name, as] = text.slice(1).split(":") as [string, string?];
      if (!Object.hasOwn(args, name)) return fail(`$${name} is not one of its args`);
      return as === undefined ? { arg: name } : { arg: name, as };
    }
    if (kind === "text") return { value: text.slice(1, -1).replace(/\\(.)/g, "$1") };
    if (kind === "num") return { value: Number(text) };
    if (kind === "name" && text === "null") return { value: null };
    if (kind === "name" && (text === "true" || text === "false")) return { value: text === "true" };
    return fail(`expected an argument such as $name, null, true, 1 or 'text', not ${text}`);
  };
  const steps: CallStep[] = [];
  do {
    const { kind, text } = next();
    if (kind !== "name") return fail(`expected the name of a method or field, not ${text}`);
    const step: CallStep = { name: text };
    if (taken("(")) {
      step.args = [];
      if (!taken(")")) {
        do step.args.push(readArg());
        while (taken(","));
        if (!taken(")")) return fail(`expected "," or ")", not ${next().text}`);
      }
    }
    steps.push(step);
  } while (taken("."));
  if (i < tokens.length) return fail(`expected "." or the end, not ${next().text}`);
  const used = new Set(
    steps.flatMap((s) => (s.args ?? []).flatMap((a) => ("arg" in a ? [a.arg] : []))),
  );
  const unused = Object.keys(args).filter((name) => !used.has(name));
  if (unused.length > 0) return fail(`it does not use ${unused.map((n) => `$${n}`).join(", ")}`);
  return steps;
}

type Category = "statements" | "expressions" | "conditions";

interface Declared {
  target: { plugin: string; service?: string; statics?: string };
  /** By construct name, the record of the construct in the IR. */
  constructs: ReadonlyMap<string, { category: Category; record: Record<string, unknown> }>;
  /** The build (round) that declared it; see beginPluginApiBuild. */
  generation: number;
}

/** Every plugin API defined in this process, by namespace. */
const declared = new Map<string, Declared>();

/**
 * The current build (round) of this process. `buildProject` calls
 * `beginPluginApiBuild` at the start of each build: `watch` rebuilds
 * in one process, but only re-reads modules under the scripts
 * folder. A declaration re-read this round replaces its previous
 * round's (an edited declaration is the new truth); a declaration
 * from an earlier round that was not re-read — one in a shared
 * module outside the scripts folder — stays, and only two different
 * declarations within the same round clash. Internal.
 */
let generation = 0;
export function beginPluginApiBuild(): void {
  generation++;
}

/** A stable text of a declaration part, for telling two declarations apart. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * Declare the part of another plugin's public API that a script uses, and
 * get typed builders for it. Engine only. When the plugin is not
 * installed the script still loads, with a warning: statements do
 * nothing, expressions have no value and conditions are false.
 *
 * ```ts
 * const economy = definePluginApi({
 *   namespace: "economy",
 *   plugin: "Vault",
 *   service: "net.milkbowl.vault.economy.Economy",
 *   expressions: {
 *     balance: { args: { player: "player" }, returns: "number", call: "getBalance($player)" },
 *   },
 * });
 * economy.balance({ player: player() }); // NumExpr
 * economy.available(); // Cond
 * ```
 */
export function definePluginApi<
  const S extends Record<string, PluginStatementDef> = Record<never, never>,
  const E extends Record<string, PluginExpressionDef> = Record<never, never>,
  const C extends Record<string, PluginConditionDef> = Record<never, never>,
>(def: PluginApiDef<S, E, C>): PluginApi<S, E, C> {
  const ns = def.namespace;
  const fail = (problem: string): never => {
    throw new Error(`definePluginApi: ${ns}: ${problem}`);
  };
  if (!PLUGIN_NAME.test(def.plugin)) fail(`'${def.plugin}' is not the name of a plugin`);
  if (def.service !== undefined && def.statics !== undefined) {
    fail("give either service or statics, not both");
  }
  const type = def.service ?? def.statics;
  if (type !== undefined && !CLASS_NAME.test(type)) {
    fail(`'${type}' must be the full name of a class, such as com.example.Api`);
  }

  const constructs = new Map<string, { category: Category; record: Record<string, unknown> }>();
  const read = (category: Category): Record<string, { args: Record<string, PluginValueType> }> => {
    const out: Record<
      string,
      { args: Record<string, PluginValueType>; returns?: PluginValueType }
    > = {};
    const given = (def[category] ?? {}) as Record<string, PluginStatementDef | PluginExpressionDef>;
    for (const [name, d] of Object.entries(given)) {
      if (name === "available") fail("the name 'available' is taken by the library");
      const args = { ...d.args };
      const returns = "returns" in d ? d.returns : undefined;
      for (const t of [...Object.values(args), ...(returns === undefined ? [] : [returns])]) {
        if (!VALUE_TYPES.has(t)) fail(`${name}: unknown type '${t}'`);
      }
      if (category === "expressions" && returns === undefined) fail(`${name}: returns is missing`);
      const call = parseCall(d.call, args, (problem) => fail(`${name}: "${d.call}": ${problem}`));
      out[name] = returns === undefined ? { args } : { args, returns };
      constructs.set(name, { category, record: { ...out[name], call } });
    }
    return out;
  };
  const statements = read("statements");
  const expressions = read("expressions") as Record<string, AnyExpressionDef>;
  const conditions = { ...read("conditions"), available: { args: {} } };
  const target = {
    plugin: def.plugin,
    ...(def.service === undefined ? {} : { service: def.service }),
    ...(def.statics === undefined ? {} : { statics: def.statics }),
  };
  // One declaration per namespace in a build: the IR of every script
  // is written from this record, so a second, different declaration
  // within the same build would silently rewrite the first one's
  // calls. The same declaration again (a module read twice) is the
  // same record, and is allowed; anything else in this build is
  // refused before anything changes. A declaration from an earlier
  // build (watch round) that is re-read now simply replaces it.
  const previous = declared.get(ns);
  if (previous !== undefined && previous.generation === generation) {
    if (canonical(previous.target) !== canonical(target)) {
      fail(
        "already declared for another plugin or service; declare each plugin API once and import it",
      );
    }
    for (const name of new Set([...previous.constructs.keys(), ...constructs.keys()])) {
      const known = previous.constructs.get(name);
      const now = constructs.get(name);
      if (known !== undefined && now !== undefined) {
        if (canonical(known) !== canonical(now)) {
          fail(
            `'${name}' is already declared with a different call; declare it once and import it`,
          );
        }
      } else {
        fail(`the namespace is already declared without '${name}'; declare it once and import it`);
      }
    }
  }
  const { version: _, ...builders } = definePluginConstructs({
    namespace: ns,
    statements,
    expressions,
    conditions,
  });
  declared.set(ns, { target, constructs, generation });
  return builders as unknown as PluginApi<S, E, C>;
}

/**
 * The IR root's `pluginApis` record for the extension node ids of a
 * script: by namespace, the plugin and the calls of the constructs that
 * are used. What a script does not use cannot keep it from loading when
 * the plugin changes.
 */
export function pluginApiRecord(ids: Iterable<string>): Record<string, unknown> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const id of [...ids].filter(isPluginApiId).sort()) {
    const colon = id.indexOf(":");
    const ns = id.slice(0, colon);
    const api = declared.get(ns) as Declared;
    const entry = (out[ns] ??= { ...api.target });
    const construct = api.constructs.get(id.slice(colon + 1));
    if (construct === undefined) continue; // available()
    const group = (entry[construct.category] ??= {}) as Record<string, unknown>;
    group[id.slice(colon + 1)] = construct.record;
  }
  return out;
}

/** A call as it was written, for people to read. */
export function callText(call: readonly unknown[]): string {
  const arg = (a: CallArg): string =>
    "arg" in a
      ? `$${a.arg}${a.as === undefined ? "" : `:${a.as}`}`
      : typeof a.value === "string"
        ? `'${a.value.replace(/['\\]/g, "\\$&")}'`
        : String(a.value);
  return (call as readonly CallStep[])
    .map((s) => (s.args === undefined ? s.name : `${s.name}(${s.args.map(arg).join(", ")})`))
    .join(".");
}
