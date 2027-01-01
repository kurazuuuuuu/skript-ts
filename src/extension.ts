/**
 * Extensions: new statements, expressions, conditions and events
 * defined outside the library, without editing the AST unions, the
 * emitter or the engine dispatch.
 *
 * An extension has a namespace and a version. Each construct it
 * defines becomes a namespaced node (`extStmt` / `extExpr` /
 * `extCond` / `extEvent`, id `"<namespace>:<name>"`) in the AST and
 * the IR. The `.sk` form is optional: a construct with an `sk`
 * function emits through it, one without is engine-only, and a
 * script using it deploys as IR only. The engine side resolves the
 * id to a handler that a Paper plugin registered (docs/extensions.md).
 */
import type {
  BlockExpr,
  BlockExprInput,
  BoolExpr,
  BoolExprInput,
  Cond,
  DateExpr,
  DateExprInput,
  EntityExpr,
  EntityExprInput,
  EventPriority,
  Expr,
  ExtArgs,
  ItemExpr,
  ItemExprInput,
  LocationExpr,
  LocationExprInput,
  NumArg,
  NumExpr,
  PlayerExpr,
  PlayerExprInput,
  SourceLoc,
  Stmt,
  TextExpr,
  TextExprInput,
  TimespanExpr,
  TimespanExprInput,
  TopLevel,
  VariableExpr,
  WorldExpr,
  WorldExprInput,
} from "./ast.js";
import type { EventBody } from "./builder.js";
import { captureLoc } from "./loc.js";

/** Expression argument slots: the value is an expression of that kind ("any": any expression). */
export type ExtExprArgType =
  | "player"
  | "entity"
  | "block"
  | "item"
  | "location"
  | "number"
  | "text"
  | "boolean"
  | "world"
  | "timespan"
  | "date"
  | "any";

/**
 * Literal argument slots: the value is a plain TypeScript value fixed
 * when the script is built. "textListLiteral" is a list of strings.
 */
export type ExtLiteralArgType =
  | "textLiteral"
  | "textListLiteral"
  | "numberLiteral"
  | "booleanLiteral";

/**
 * Slots the handler reads in a shape of their own:
 * - "template": a text whose literal parts stay apart from the values
 *   of the expressions in it (the handler binds or escapes the values,
 *   for example as SQL parameters)
 * - "variable": a script variable the handler can read and write
 */
export type ExtSpecialArgType = "template" | "variable";

/** An argument slot type. A trailing "?" makes the slot optional. */
export type ExtArgType =
  | ExtExprArgType
  | ExtLiteralArgType
  | ExtSpecialArgType
  | `${ExtExprArgType}?`
  | `${ExtLiteralArgType}?`
  | `${ExtSpecialArgType}?`;

/** The argument slots of a construct, by name. */
export type ExtArgSpec = Readonly<Record<string, ExtArgType>>;

/**
 * The argument slots of an event: literals only. The engine matches
 * a fired event against each handler's literal arguments; there is
 * no trigger to evaluate an expression in before the handler runs.
 */
export type ExtEventArgSpec = Readonly<Record<string, ExtLiteralArgType | `${ExtLiteralArgType}?`>>;

/** The kinds an extension expression can evaluate to. */
export type ExtReturnType = Exclude<ExtExprArgType, "any"> | "any";

type BaseType<T extends ExtArgType> = T extends `${infer B}?` ? B : T;

type InputOf<T extends string> = T extends "player"
  ? PlayerExprInput
  : T extends "entity"
    ? EntityExprInput
    : T extends "block"
      ? BlockExprInput
      : T extends "item"
        ? ItemExprInput
        : T extends "location"
          ? LocationExprInput
          : T extends "number"
            ? NumArg
            : T extends "text" | "template"
              ? TextExprInput | string
              : T extends "variable"
                ? VariableExpr
                : T extends "boolean"
                  ? BoolExprInput | boolean
                  : T extends "world"
                    ? WorldExprInput
                    : T extends "timespan"
                      ? TimespanExprInput
                      : T extends "date"
                        ? DateExprInput
                        : T extends "textLiteral"
                          ? string
                          : T extends "textListLiteral"
                            ? readonly string[]
                            : T extends "numberLiteral"
                              ? number
                              : T extends "booleanLiteral"
                                ? boolean
                                : Expr | string | number | boolean;

type OutputOf<T extends ExtReturnType> = T extends "player"
  ? PlayerExpr
  : T extends "entity"
    ? EntityExpr
    : T extends "block"
      ? BlockExpr
      : T extends "item"
        ? ItemExpr
        : T extends "location"
          ? LocationExpr
          : T extends "number"
            ? NumExpr
            : T extends "text"
              ? TextExpr
              : T extends "boolean"
                ? BoolExpr
                : T extends "world"
                  ? WorldExpr
                  : T extends "timespan"
                    ? TimespanExpr
                    : T extends "date"
                      ? DateExpr
                      : Expr;

type RequiredKeys<A extends ExtArgSpec> = {
  [K in keyof A]: A[K] extends `${string}?` ? never : K;
}[keyof A];
type OptionalKeys<A extends ExtArgSpec> = Exclude<keyof A, RequiredKeys<A>>;
type Simplify<T> = { [K in keyof T]: T[K] };

/** The argument object a builder takes for the slots `A`. */
export type ExtArgsInput<A extends ExtArgSpec> = Simplify<
  { [K in RequiredKeys<A>]: InputOf<BaseType<A[K]>> } & {
    [K in OptionalKeys<A>]?: InputOf<BaseType<A[K]>>;
  }
>;

/**
 * What an `sk` function receives: every expression slot as its
 * emitted Skript expression text, every literal slot as its value
 * converted with String(). An absent optional slot is undefined.
 */
export type ExtSkArgs<A extends ExtArgSpec> = Simplify<
  { readonly [K in RequiredKeys<A>]: string } & {
    readonly [K in OptionalKeys<A>]?: string;
  }
>;

/** A statement. `sk` returns the statement line(s); several lines are separated by "\n". */
export interface ExtStatementDef<A extends ExtArgSpec = ExtArgSpec> {
  args: A;
  sk?: (args: ExtSkArgs<A>) => string;
  doc?: string;
}

/** An expression. `sk` returns a Skript expression usable in any value position. */
export interface ExtExpressionDef<
  A extends ExtArgSpec = ExtArgSpec,
  R extends ExtReturnType = ExtReturnType,
> {
  args: A;
  returns: R;
  sk?: (args: ExtSkArgs<A>) => string;
  doc?: string;
}

/**
 * A condition. `sk` returns the positive form; `skNot` the negated
 * form. A condition without `skNot` cannot be emitted under a not()
 * that the emitter cannot lower to an else branch.
 */
export interface ExtConditionDef<A extends ExtArgSpec = ExtArgSpec> {
  args: A;
  sk?: (args: ExtSkArgs<A>) => string;
  skNot?: (args: ExtSkArgs<A>) => string;
  doc?: string;
}

/**
 * An event. `sk` returns the header without its trailing ":" (for example `on rain start`).
 * `context` is what a body written as a function is given: for example the
 * builders of the values that exist in this event only.
 */
export interface ExtEventDef<A extends ExtEventArgSpec = ExtEventArgSpec, X = unknown> {
  args: A;
  context?: X;
  sk?: (args: ExtSkArgs<A>) => string;
  doc?: string;
}

/** Constraint shapes for inference: `never` parameters accept any typed sk function. */
export interface AnyStatementDef {
  args: ExtArgSpec;
  sk?: (args: never) => string;
  doc?: string;
}
export interface AnyExpressionDef extends AnyStatementDef {
  returns: ExtReturnType;
}
export interface AnyConditionDef extends AnyStatementDef {
  skNot?: (args: never) => string;
}
interface AnyEventDef {
  args: ExtEventArgSpec;
  context?: unknown;
  sk?: (args: never) => string;
  doc?: string;
}

/** The definition passed to defineExtension. */
export interface ExtensionDef<
  S extends Record<string, AnyStatementDef>,
  E extends Record<string, AnyExpressionDef>,
  C extends Record<string, AnyConditionDef>,
  V extends Record<string, AnyEventDef>,
> {
  /** Lower-case letters, digits, "-" and "_", starting with a letter. "skript-ts" is reserved. */
  namespace: string;
  /** MAJOR.MINOR.PATCH. The engine refuses a script whose extension major version differs from the loaded handler's. */
  version: string;
  /** Plain `{ args }` objects, or extStatement(...) when there is an sk function. */
  statements?: S;
  /** Plain `{ args, returns }` objects, or extExpression(...) when there is an sk function. */
  expressions?: E;
  /** Plain `{ args }` objects, or extCondition(...) when there is an sk function. */
  conditions?: C;
  /** Plain `{ args }` objects, or extEvent(...) when there is an sk function. */
  events?: V;
}

/*
 * Typed definition helpers. A definition with an sk function goes
 * through one of these so the sk parameter is typed from `args`
 * (inferring it inside the defineExtension call is not reliable).
 */

/** A statement definition with its sk parameter typed from `args`. */
export function extStatement<const A extends ExtArgSpec>(
  def: ExtStatementDef<A>,
): ExtStatementDef<A> {
  return def;
}

/** An expression definition with its sk parameter typed from `args`. */
export function extExpression<const A extends ExtArgSpec, const R extends ExtReturnType>(
  def: ExtExpressionDef<A, R>,
): ExtExpressionDef<A, R> {
  return def;
}

/** A condition definition with its sk / skNot parameters typed from `args`. */
export function extCondition<const A extends ExtArgSpec>(
  def: ExtConditionDef<A>,
): ExtConditionDef<A> {
  return def;
}

/** An event definition with its sk parameter typed from `args`. */
export function extEvent<const A extends ExtEventArgSpec, X = undefined>(
  def: ExtEventDef<A, X>,
): ExtEventDef<A, X> {
  return def;
}

/** Options of an extension event handler. */
export interface ExtEventOptions {
  priority?: EventPriority;
}

type ArgsParam<A extends ExtArgSpec> = [RequiredKeys<A>] extends [never]
  ? [args?: ExtArgsInput<A>]
  : [args: ExtArgsInput<A>];

/** The context a definition declares; without one, a function as the body takes nothing. */
type ContextOf<V extends AnyEventDef> = V extends { context?: infer X }
  ? unknown extends X
    ? undefined
    : X
  : undefined;

type EventParams<V extends AnyEventDef, A extends ExtArgSpec = V["args"]> = [
  RequiredKeys<A>,
] extends [never]
  ? | [body: EventBody<ContextOf<V>>, options?: ExtEventOptions]
    | [args: ExtArgsInput<A>, body: EventBody<ContextOf<V>>, options?: ExtEventOptions]
  : [args: ExtArgsInput<A>, body: EventBody<ContextOf<V>>, options?: ExtEventOptions];

/** The builders defineExtension returns. Event builders are named on<Event>. */
export type Extension<
  S extends Record<string, AnyStatementDef>,
  E extends Record<string, AnyExpressionDef>,
  C extends Record<string, AnyConditionDef>,
  V extends Record<string, AnyEventDef>,
> = { readonly namespace: string; readonly version: string } & {
  readonly [K in keyof S]: (...args: ArgsParam<S[K]["args"]>) => Stmt;
} & {
  readonly [K in keyof E]: (...args: ArgsParam<E[K]["args"]>) => OutputOf<E[K]["returns"]>;
} & {
  readonly [K in keyof C]: (...args: ArgsParam<C[K]["args"]>) => Cond;
} & {
  readonly [K in keyof V as `on${Capitalize<K & string>}`]: (
    ...args: EventParams<V[K]>
  ) => TopLevel;
};

type Category = "statement" | "expression" | "condition" | "event";

interface Registered {
  namespace: string;
  version: string;
  category: Category;
  def: {
    args: ExtArgSpec;
    sk?: (args: Record<string, string>) => string;
    skNot?: (args: Record<string, string>) => string;
  };
}

/**
 * Every construct defined in this process, by id. A later
 * defineExtension with the same namespace replaces the earlier one
 * (watch mode re-imports scripts on every save).
 */
const registry = new Map<string, Registered>();
/** null: a plugin API (src/plugin-api.ts), which the engine serves itself and which has no version. */
const namespaceVersions = new Map<string, string | null>();

const NAMESPACE = /^[a-z][a-z0-9_-]*$/;
const NAME = /^[a-z][A-Za-z0-9]*$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const RESERVED_NAMESPACES: ReadonlySet<string> = new Set(["skript-ts", "skript", "minecraft"]);
const ARG_TYPES: ReadonlySet<string> = new Set([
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
  "any",
  "textLiteral",
  "textListLiteral",
  "numberLiteral",
  "booleanLiteral",
  "template",
  "variable",
]);

function checkArgSpec(definer: string, id: string, spec: ExtArgSpec): void {
  for (const [name, type] of Object.entries(spec)) {
    if (!NAME.test(name)) {
      throw new Error(`${definer}: ${id}: argument name '${name}' must match ${NAME}`);
    }
    const base = type.endsWith("?") ? type.slice(0, -1) : type;
    if (!ARG_TYPES.has(base)) {
      throw new Error(`${definer}: ${id}: argument '${name}' has unknown type '${type}'`);
    }
  }
}

function toArgExpr(value: Expr | string | number | boolean): Expr {
  if (typeof value === "string") return { kind: "string", value };
  if (typeof value === "number") return { kind: "number", value };
  if (typeof value === "boolean") return { kind: "boolean", value };
  return value;
}

const LITERAL_JS_TYPE: Readonly<Record<string, string>> = {
  textLiteral: "string",
  numberLiteral: "number",
  booleanLiteral: "boolean",
};

function buildArgs(id: string, spec: ExtArgSpec, input: unknown): ExtArgs {
  const given: Record<string, unknown> =
    input === undefined ? {} : (input as Record<string, unknown>);
  if (typeof given !== "object" || given === null || Array.isArray(given)) {
    throw new Error(`${id}: arguments must be an object`);
  }
  for (const key of Object.keys(given)) {
    if (!(key in spec)) throw new Error(`${id}: unknown argument '${key}'`);
  }
  const out: Record<string, ExtArgs[string]> = {};
  for (const [name, type] of Object.entries(spec)) {
    const optional = type.endsWith("?");
    const base = optional ? type.slice(0, -1) : type;
    const value = given[name];
    if (value === undefined) {
      if (!optional) throw new Error(`${id}: missing argument '${name}'`);
      continue;
    }
    if (base === "textListLiteral") {
      if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) {
        throw new Error(`${id}: argument '${name}' must be a list of string literals`);
      }
      out[name] = [...(value as readonly string[])];
      continue;
    }
    const literalType = LITERAL_JS_TYPE[base];
    if (literalType !== undefined) {
      if (typeof value !== literalType) {
        throw new Error(`${id}: argument '${name}' must be a ${literalType} literal`);
      }
      out[name] = value as string | number | boolean;
      continue;
    }
    if (base === "variable") {
      if (typeof value !== "object" || value === null || (value as Expr).kind !== "variable") {
        throw new Error(`${id}: argument '${name}' must be a variable`);
      }
      out[name] = value as Expr;
    } else if (typeof value === "object" && value !== null && "kind" in value) {
      out[name] = value as Expr;
    } else if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      out[name] = toArgExpr(value);
    } else {
      throw new Error(`${id}: argument '${name}' must be an expression`);
    }
  }
  return out;
}

function withLoc<T extends { loc?: SourceLoc }>(node: T): T {
  const loc = captureLoc();
  if (loc !== undefined) node.loc = loc;
  return node;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Define an extension and get its typed builders.
 *
 * ```ts
 * const coins = defineExtension({
 *   namespace: "coins",
 *   version: "1.0.0",
 *   statements: { give: { args: { target: "player", amount: "number" } } },
 *   expressions: { balance: { args: { target: "player" }, returns: "number" } },
 * });
 * coins.give({ target: player(), amount: 5 }); // Stmt, engine-only (no sk)
 * coins.balance({ target: player() });        // NumExpr
 * ```
 */
export function defineExtension<
  const S extends Record<string, AnyStatementDef> = Record<never, never>,
  const E extends Record<string, AnyExpressionDef> = Record<never, never>,
  const C extends Record<string, AnyConditionDef> = Record<never, never>,
  const V extends Record<string, AnyEventDef> = Record<never, never>,
>(def: ExtensionDef<S, E, C, V>): Extension<S, E, C, V> {
  return defineExtensionImpl(def, "extension");
}

/** The namespace of the library's own builtins (docs/extensions.md). */
export const BUILTIN_NAMESPACE = "skript-ts";

/**
 * Define library builtins under the reserved "skript-ts" namespace.
 * Internal: several builtin groups share the namespace (a later group
 * adds to it instead of replacing it), and builtins never appear in
 * the IR `extensions` record because they ship with the engine.
 */
export function defineBuiltins<
  const S extends Record<string, AnyStatementDef> = Record<never, never>,
  const E extends Record<string, AnyExpressionDef> = Record<never, never>,
  const C extends Record<string, AnyConditionDef> = Record<never, never>,
  const V extends Record<string, AnyEventDef> = Record<never, never>,
>(def: Omit<ExtensionDef<S, E, C, V>, "namespace" | "version">): Extension<S, E, C, V> {
  return defineExtensionImpl({ ...def, namespace: BUILTIN_NAMESPACE, version: "0.0.0" }, "builtin");
}

/** The constructs of a plugin API (definePluginApi, src/plugin-api.ts). Internal. */
export function definePluginConstructs<
  S extends Record<string, AnyStatementDef>,
  E extends Record<string, AnyExpressionDef>,
  C extends Record<string, AnyConditionDef>,
>(
  def: Omit<ExtensionDef<S, E, C, Record<never, never>>, "version" | "events">,
): Extension<S, E, C, Record<never, never>> {
  return defineExtensionImpl({ ...def, version: "0.0.0" }, "pluginApi");
}

function defineExtensionImpl<
  S extends Record<string, AnyStatementDef>,
  E extends Record<string, AnyExpressionDef>,
  C extends Record<string, AnyConditionDef>,
  V extends Record<string, AnyEventDef>,
>(
  def: ExtensionDef<S, E, C, V>,
  source: "extension" | "builtin" | "pluginApi",
): Extension<S, E, C, V> {
  const ns = def.namespace;
  const definer = source === "pluginApi" ? "definePluginApi" : "defineExtension";
  // defineExtension takes "skript-ts-...", because the addons of this
  // library are defined with it; the engine refuses a plugin that does.
  const reserved =
    RESERVED_NAMESPACES.has(ns) || (source === "pluginApi" && ns.startsWith("skript-ts-"));
  if (source !== "builtin" && (!NAMESPACE.test(ns) || reserved)) {
    throw new Error(
      `${definer}: namespace '${ns}' must match ${NAMESPACE} and not be one of ${[...RESERVED_NAMESPACES].join(", ")}, skript-ts-*`,
    );
  }
  if (!VERSION.test(def.version)) {
    throw new Error(`${definer}: ${ns}: version '${def.version}' must be MAJOR.MINOR.PATCH`);
  }
  if (source !== "builtin") {
    for (const [id, entry] of registry) {
      if (entry.namespace === ns) registry.delete(id);
    }
    namespaceVersions.set(ns, source === "pluginApi" ? null : def.version);
  }

  const builders: Record<string, unknown> = { namespace: ns, version: def.version };
  const claim = (builderName: string, id: string): void => {
    if (builderName in builders) {
      throw new Error(`${definer}: ${id}: builder name '${builderName}' is already used`);
    }
  };
  const register = (category: Category, name: string, entry: Registered["def"]): string => {
    const id = `${ns}:${name}`;
    if (!NAME.test(name)) throw new Error(`${definer}: ${id}: name must match ${NAME}`);
    checkArgSpec(definer, id, entry.args);
    registry.set(id, { namespace: ns, version: def.version, category, def: entry });
    return id;
  };

  for (const [name, d] of Object.entries(def.statements ?? {}) as [string, ExtStatementDef][]) {
    const id = register("statement", name, d as Registered["def"]);
    claim(name, id);
    builders[name] = (input?: unknown): Stmt => {
      const node: Extract<Stmt, { kind: "extStmt" }> = {
        kind: "extStmt",
        id,
        args: buildArgs(id, d.args, input),
      };
      return withLoc(node);
    };
  }
  for (const [name, d] of Object.entries(def.expressions ?? {}) as [string, ExtExpressionDef][]) {
    const id = register("expression", name, d as Registered["def"]);
    claim(name, id);
    builders[name] = (input?: unknown): Expr => ({
      kind: "extExpr",
      id,
      args: buildArgs(id, d.args, input),
    });
  }
  for (const [name, d] of Object.entries(def.conditions ?? {}) as [string, ExtConditionDef][]) {
    const id = register("condition", name, d as Registered["def"]);
    claim(name, id);
    builders[name] = (input?: unknown): Cond => ({
      kind: "extCond",
      id,
      args: buildArgs(id, d.args, input),
    });
  }
  for (const [name, d] of Object.entries(def.events ?? {}) as [string, ExtEventDef][]) {
    const id = register("event", name, d as Registered["def"]);
    for (const [arg, type] of Object.entries(d.args)) {
      const base = type.replace(/\?$/, "");
      if (!(base in LITERAL_JS_TYPE) && base !== "textListLiteral") {
        throw new Error(`${definer}: ${id}: event argument '${arg}' must be a literal slot`);
      }
    }
    const builderName = `on${capitalize(name)}`;
    claim(builderName, id);
    builders[builderName] = (...params: unknown[]): TopLevel => {
      const argsGiven = !Array.isArray(params[0]) && typeof params[0] !== "function";
      const input = argsGiven ? params[0] : undefined;
      const given = (argsGiven ? params[1] : params[0]) as EventBody<unknown> | undefined;
      const body = typeof given === "function" ? given(d.context) : given;
      const options = (argsGiven ? params[2] : params[1]) as ExtEventOptions | undefined;
      if (!Array.isArray(body)) {
        throw new Error(`${id}: the event body must be an array of statements`);
      }
      const node: Extract<TopLevel, { kind: "extEvent" }> = {
        kind: "extEvent",
        id,
        args: buildArgs(id, d.args, input),
        body,
      };
      if (options?.priority !== undefined) node.priority = options.priority;
      return withLoc(node);
    };
  }
  return builders as Extension<S, E, C, V>;
}

function lookup(id: string, category: Category): Registered {
  const entry = registry.get(id);
  if (entry === undefined) {
    throw new Error(
      `extension '${id}' is not defined in this process (defineExtension was not run)`,
    );
  }
  if (entry.category !== category) {
    throw new Error(`extension '${id}' is a ${entry.category}, not a ${category}`);
  }
  return entry;
}

const CATEGORY_OF_KIND: Readonly<Record<string, Category>> = {
  extStmt: "statement",
  extExpr: "expression",
  extCond: "condition",
  extEvent: "event",
};

/** True when the extension node with this kind and id has no .sk form. */
export function isEngineOnlyExtension(kind: string, id: string): boolean {
  const category = CATEGORY_OF_KIND[kind];
  if (category === undefined) return false;
  return lookup(id, category).def.sk === undefined;
}

/** The ids of the extension constructs defined so far that have a .sk form. */
export function extensionsWithSk(): string[] {
  return [...registry].filter(([, { def }]) => def.sk !== undefined).map(([id]) => id);
}

/** The arguments of an extension node its handler can write to: those in a "variable" slot. */
export function writtenArgs(node: { kind: string; id: string; args: ExtArgs }): VariableExpr[] {
  const category = CATEGORY_OF_KIND[node.kind];
  if (category === undefined) return [];
  return Object.entries(lookup(node.id, category).def.args)
    .filter(([name, type]) => type.replace(/\?$/, "") === "variable" && name in node.args)
    .map(([name]) => node.args[name] as VariableExpr);
}

/** Whether the extension node id belongs to a plugin API. */
export function isPluginApiId(id: string): boolean {
  return namespaceVersions.get(id.slice(0, id.indexOf(":"))) === null;
}

/** The version of every extension the node ids belong to, sorted by namespace. Plugin APIs have none. */
export function extensionVersions(ids: Iterable<string>): Record<string, string> {
  const namespaces = new Set<string>();
  for (const id of ids) {
    const ns = id.slice(0, id.indexOf(":"));
    if (ns !== BUILTIN_NAMESPACE) namespaces.add(ns);
  }
  const out: Record<string, string> = {};
  for (const ns of [...namespaces].sort()) {
    const version = namespaceVersions.get(ns);
    if (version === undefined) {
      throw new Error(`extension namespace '${ns}' is not defined in this process`);
    }
    if (version !== null) out[ns] = version;
  }
  return out;
}

/**
 * Emit an extension node's .sk text through its definition. `emitArg`
 * turns an expression slot into Skript expression text.
 */
export function emitExtension(
  kind: "extStmt" | "extExpr" | "extCond" | "extEvent",
  id: string,
  args: ExtArgs,
  emitArg: (e: Expr) => string,
  negated = false,
): string {
  const category = CATEGORY_OF_KIND[kind] as Category;
  const entry = lookup(id, category);
  const fn = negated ? entry.def.skNot : entry.def.sk;
  if (fn === undefined) {
    throw new Error(
      negated
        ? `extension condition '${id}' has no skNot form, so not(...) cannot be emitted`
        : `extension ${category} '${id}' is engine-only: its definition has no sk form`,
    );
  }
  const skArgs: Record<string, string> = {};
  for (const [name, value] of Object.entries(args)) {
    skArgs[name] = Array.isArray(value)
      ? value.join(", ")
      : typeof value === "object"
        ? emitArg(value as Expr)
        : String(value);
  }
  return fn(skArgs);
}
