import type {
  BlockExpr,
  BoolExpr,
  BoolExprInput,
  BossBarExpr,
  DateExpr,
  EntityExpr,
  Expr,
  InventoryExpr,
  ItemExpr,
  LocationExpr,
  NumArg,
  NumExpr,
  PlayerExpr,
  Stmt,
  TextExpr,
  TextExprInput,
  TimespanExpr,
  TopLevel,
  WorldExpr,
} from "../../ast.js";
import type { Value } from "../../builder.js";
import { FN_HANDLE_BRAND, isExprValue, toExpr, withLoc } from "../../builder.js";
import type { FunctionParam, FunctionTypeName } from "./ast.js";
import { bool, num, str } from "../values/api.js";

export type { FunctionTypeName, FunctionParam } from "./ast.js";

// ---------------------------------------------------------------------------
// Core language (phase 13): custom functions
//
// Semantics mirror the real Skript 2.17.1, verified against the
// sandbox server with hand-written probe scripts (six rounds; see
// the development log):
//
// - A function is global: callable from any script, before or
//   after its definition in file order. Names are case-sensitive.
// - Parameters are local variables of the call's fresh frame,
//   named after the parameter, and writable. Locals never leak
//   between the caller and the callee, nor between calls; globals
//   are shared as usual. Recursion works — every call is a frame.
// - Calls are resolved by signature. A value whose type does not
//   match its parameter is NOT converted: literals fail Skript's
//   parse, and a runtime value simply leaves the parameter unset
//   (the body still runs). Passing a missing value does the same —
//   and does not trigger the parameter's default: defaults apply
//   only to omitted arguments. Defaults are arbitrary expressions
//   evaluated at call time before any parameter is bound, so they
//   can read globals but never the arguments.
// - return carries a value (Skript has no bare return); it exits
//   the function at once, from inside loops too, and the value is
//   type-checked against the declared return type (a mismatch at
//   runtime means the call yields no value). A value function
//   that never returns yields no value. Early exit without a
//   value is stopTrigger() (Skript's `stop`).
// - A plural parameter (a type like "numbers") collects the
//   remaining arguments: spread values, one list, or a single
//   value all work, and inside the body it is the local list
//   {_name::*}. A function declared with a plural return type
//   ("objects") returns a list; assigning a multi-value result
//   to a scalar variable yields no value.
// - Function bodies have no event context (player and friends
//   are a parse error under Skript — pass what you need in as a
//   parameter). A wait inside a function detaches: the caller
//   resumes the moment the wait starts, the call yields no value,
//   the rest of the body still runs later, and any return after
//   the wait is lost (Skript warns about exactly this at parse).
// ---------------------------------------------------------------------------

const FUNCTION_TYPES: ReadonlySet<string> = new Set([
  "number",
  "numbers",
  "text",
  "texts",
  "boolean",
  "booleans",
  "player",
  "players",
  "location",
  "locations",
  "object",
  "objects",
  "block",
  "item",
  "entity",
  "timespan",
  "timespans",
  "date",
  "dates",
]);

function requireFunctionName(name: string): string {
  if (typeof name !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new RangeError(`invalid function name: ${String(name)}`);
  }
  return name;
}

function requireFunctionType(type: FunctionTypeName, what: string): FunctionTypeName {
  if (!FUNCTION_TYPES.has(type)) {
    throw new RangeError(`invalid ${what} type: ${String(type)}`);
  }
  return type;
}

/** True for a plural function type ("numbers", "objects", ...): it takes / returns a list. */
export function isPluralType(type: FunctionTypeName): boolean {
  return type.endsWith("s");
}

/**
 * Construct one parameter of a custom function: a name and a
 * Skript type, plus an optional default expression (used only
 * when a call omits the argument). A plural type ("numbers",
 * "objects", ...) makes the parameter collect the remaining
 * arguments as a list; it must be the last parameter.
 */
export function param<T extends FunctionTypeName>(
  name: string,
  type: T,
  defaultValue?: Value,
): FunctionParam<T> {
  if (typeof name !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new RangeError(`invalid parameter name: ${String(name)}`);
  }
  requireFunctionType(type, "parameter");
  if (defaultValue === undefined) return { name, type };
  return { name, type, default: toExpr(defaultValue) };
}

/**
 * Construct a custom function declaration: a name, its parameters
 * (from param()), a return type (null for a void function) and a
 * body. Functions are top-level declarations, like events and
 * commands, and are callable from anywhere in the program.
 */
export function defineFunction(
  name: string,
  params: readonly FunctionParam[],
  returnType: FunctionTypeName | null,
  body: readonly Stmt[],
): TopLevel {
  requireFunctionName(name);
  if (returnType !== null) requireFunctionType(returnType, "return");
  const plurals = params.filter((p) => isPluralType(p.type));
  if (plurals.length > 1) {
    throw new RangeError(`function ${name}: at most one plural parameter is allowed`);
  }
  if (plurals.length === 1 && params[params.length - 1] !== plurals[0]) {
    throw new RangeError(`function ${name}: a plural parameter must be the last parameter`);
  }
  return withLoc({ kind: "function", name, params, returnType, body });
}

/** Construct a function-call expression: invoke a custom function and use its return value. */
export function call(name: string, ...args: Value[]): Expr {
  return { kind: "functionCall", name: requireFunctionName(name), args: args.map(toExpr) };
}

/** Construct a function-call statement: invoke a custom function for its effects, discarding any return value. */
export function callStmt(name: string, ...args: Value[]): Stmt {
  return withLoc({ kind: "callStmt", name: requireFunctionName(name), args: args.map(toExpr) });
}

// ---------------------------------------------------------------------------
// Typed function handles (feedback E2): defineFn is defineFunction
// plus a handle the type checker can call. The handle removes the
// two unchecked spots of the string-name API — a misspelled name
// is an unknown identifier (not a runtime string), and argument
// count / kinds are a mapped tuple over the parameters' declared
// type literals, so tsc checks every call site.
// ---------------------------------------------------------------------------

/**
 * The argument kind one declared parameter type accepts through a
 * typed handle: JS primitives for "number" / "text" / "boolean"
 * (normalized to num() / str() / bool() at runtime), an Expr for
 * every other singular type, and — for a plural type (its name
 * ends in "s") — one Expr or an array of Exprs, flattened into
 * the call's argument list at runtime ("numbers" also accepts
 * plain JS numbers, normalized like the singular "number").
 * The value-kind types
 * ("player", "entity", "block", "item", "location" and their
 * plurals) accept only expressions branded with that kind
 * (feedback T1): an entity expression cannot fill a player
 * parameter, while a player expression can fill an entity one.
 */
export type FnArg<T extends FunctionTypeName> = T extends "players"
  ? PlayerExpr | readonly PlayerExpr[]
  : T extends "entities"
    ? EntityExpr | readonly EntityExpr[]
    : T extends "blocks"
      ? BlockExpr | readonly BlockExpr[]
      : T extends "items"
        ? ItemExpr | readonly ItemExpr[]
        : T extends "locations"
          ? LocationExpr | readonly LocationExpr[]
          : T extends "numbers"
            ? NumArg | readonly NumArg[]
            : T extends "texts"
              ? TextExprInput | readonly TextExprInput[]
              : T extends "booleans"
                ? BoolExprInput | readonly BoolExprInput[]
                : T extends `${string}s`
                  ? Expr | readonly Expr[]
                  : T extends "number"
                    ? NumArg
                    : T extends "text"
                      ? string | TextExprInput
                      : T extends "boolean"
                        ? boolean | BoolExprInput
                        : T extends "player"
                          ? PlayerExpr
                          : T extends "entity"
                            ? EntityExpr
                            : T extends "block"
                              ? BlockExpr
                              : T extends "item"
                                ? ItemExpr
                                : T extends "location"
                                  ? LocationExpr
                                  : Expr;

/** The call-argument tuple of a parameter list: one FnArg per declared parameter, in order. */
export type FnArgs<Ps extends readonly FunctionParam[]> = {
  [K in keyof Ps]: FnArg<Ps[K]["type"]>;
};

/**
 * Brand assertions (feedback T1): assert a value kind the
 * compiler cannot see — a value read back from a variable, a
 * list element, a function result — so it can fill a branded
 * parameter. Identity functions; the runtime node is unchanged.
 */
export function asPlayer(expr: Expr): PlayerExpr {
  return expr as PlayerExpr;
}

/** The entity counterpart of {@link asPlayer}. */
export function asEntity(expr: Expr): EntityExpr {
  return expr as EntityExpr;
}

/** The block counterpart of {@link asPlayer}. */
export function asBlock(expr: Expr): BlockExpr {
  return expr as BlockExpr;
}

/** The item counterpart of {@link asPlayer}. */
export function asItem(expr: Expr): ItemExpr {
  return expr as ItemExpr;
}

/** The location counterpart of {@link asPlayer}. */
export function asLocation(expr: Expr): LocationExpr {
  return expr as LocationExpr;
}

/** The number counterpart of {@link asPlayer} (feedback T1, full rollout). */
export function asNum(expr: Expr): NumExpr {
  return expr as NumExpr;
}

/** The boolean counterpart of {@link asPlayer} (feedback T1, full rollout). */
export function asBool(expr: Expr): BoolExpr {
  return expr as BoolExpr;
}

/** The text counterpart of {@link asPlayer} (feedback T1, full rollout). */
export function asText(expr: Expr): TextExpr {
  return expr as TextExpr;
}

/** The world counterpart of {@link asPlayer} (feedback T1, full rollout). */
export function asWorld(expr: Expr): WorldExpr {
  return expr as WorldExpr;
}

/** The inventory counterpart of {@link asPlayer} (feedback T1, full rollout). */
export function asInventory(expr: Expr): InventoryExpr {
  return expr as InventoryExpr;
}

/** The boss-bar counterpart of {@link asPlayer} (feedback T1, full rollout). */
export function asBossBar(expr: Expr): BossBarExpr {
  return expr as BossBarExpr;
}

/** The timespan counterpart of {@link asPlayer} (feedback T1, full rollout). */
export function asTimespan(expr: Expr): TimespanExpr {
  return expr as TimespanExpr;
}

/** The date counterpart of {@link asPlayer} (feedback T1, full rollout). */
export function asDate(expr: Expr): DateExpr {
  return expr as DateExpr;
}

/** The non-callable part of a typed function handle: the definition and the statement call. */
export interface FnHandleBase<Ps extends readonly FunctionParam[]> {
  /** The TopLevel defineFunction produced for this function; script() also accepts the handle itself. */
  readonly definition: TopLevel;
  /** Invoke the function as a statement, discarding any return value (the callStmt form). */
  stmt(...args: FnArgs<Ps>): Stmt;
}

/**
 * A typed function handle. For a value-returning function the
 * handle itself is callable as an expression; for a void function
 * (return type null) the handle is only FnHandleBase — calling it
 * as an expression is a type error, and only .stmt / .definition
 * are available.
 */
export type FnHandle<
  Ps extends readonly FunctionParam[],
  R extends FunctionTypeName | null,
> = R extends null ? FnHandleBase<Ps> : FnHandleBase<Ps> & ((...args: FnArgs<Ps>) => Expr);

/** Normalize one handle argument to the expression(s) it contributes to the call. */
function normalizeFnArg(fnName: string, paramDef: FunctionParam, arg: unknown): Expr[] {
  if (isPluralType(paramDef.type)) {
    // A "numbers" plural takes plain JS numbers too, normalized to
    // num() exactly like the singular "number" below.
    const element = (value: unknown): Expr | undefined => {
      if (paramDef.type === "numbers" && typeof value === "number") return num(value);
      return isExprValue(value) ? value : undefined;
    };
    if (Array.isArray(arg)) {
      const out: Expr[] = [];
      for (const entry of arg) {
        const expr = element(entry);
        if (expr === undefined) {
          throw new RangeError(
            `function ${fnName}: argument "${paramDef.name}" (${paramDef.type}) must be expressions`,
          );
        }
        out.push(expr);
      }
      return out;
    }
    const single = element(arg);
    if (single !== undefined) return [single];
    throw new RangeError(
      `function ${fnName}: argument "${paramDef.name}" (${paramDef.type}) must be an expression or an array of expressions`,
    );
  }
  if (paramDef.type === "number" && typeof arg === "number") return [num(arg)];
  if (paramDef.type === "text" && typeof arg === "string") return [str(arg)];
  if (paramDef.type === "boolean" && typeof arg === "boolean") return [bool(arg)];
  if (isExprValue(arg)) return [arg];
  const accepted =
    paramDef.type === "number"
      ? "a number or an expression"
      : paramDef.type === "text"
        ? "a string or an expression"
        : paramDef.type === "boolean"
          ? "a boolean or an expression"
          : "an expression";
  throw new RangeError(
    `function ${fnName}: argument "${paramDef.name}" (${paramDef.type}) must be ${accepted}`,
  );
}

/**
 * Validate and normalize handle call arguments at runtime. The
 * type-level tuple already checks arity for TypeScript callers;
 * this mirrors it for callers that bypass the types: the count
 * must match the parameter list (trailing parameters with
 * defaults may be omitted, as in defineFunction), and each
 * argument is normalized by its parameter's declared kind.
 */
function normalizeFnArgs(
  fnName: string,
  params: readonly FunctionParam[],
  args: readonly unknown[],
): Expr[] {
  let minArgs = params.length;
  while (minArgs > 0 && params[minArgs - 1]?.default !== undefined) minArgs--;
  if (args.length < minArgs || args.length > params.length) {
    const expected =
      minArgs === params.length ? `${params.length}` : `${minArgs} to ${params.length}`;
    throw new RangeError(
      `function ${fnName}: expected ${expected} argument(s), got ${args.length}`,
    );
  }
  const normalized: Expr[] = [];
  for (let i = 0; i < args.length; i++) {
    const paramDef = params[i];
    if (paramDef === undefined) break;
    normalized.push(...normalizeFnArg(fnName, paramDef, args[i]));
  }
  return normalized;
}

/**
 * Construct a custom function declaration like defineFunction,
 * and return a typed handle to it. The handle's .definition is
 * the TopLevel defineFunction produced (script() accepts the
 * handle directly too); calling the handle builds the function
 * call expression with arguments checked and normalized by the
 * declared parameter types, and handle.stmt(...) builds the call
 * statement. A void function (returnType null) yields a handle
 * that is not callable as an expression at the type level.
 */
export function defineFn<Ps extends readonly FunctionParam[], R extends FunctionTypeName | null>(
  name: string,
  params: readonly [...Ps],
  returnType: R,
  body: readonly Stmt[],
): FnHandle<Ps, R> {
  const definition = defineFunction(name, params, returnType, body);
  const invoke = (...args: readonly unknown[]): Expr =>
    call(name, ...normalizeFnArgs(name, params, args));
  const stmt = (...args: readonly unknown[]): Stmt =>
    callStmt(name, ...normalizeFnArgs(name, params, args));
  const handle = Object.assign(invoke, { definition, stmt, [FN_HANDLE_BRAND]: true as const });
  return handle as unknown as FnHandle<Ps, R>;
}

/**
 * Construct a return statement: hand the value back to the caller
 * and exit the function immediately. Only meaningful inside a
 * defineFunction body whose return type is not null (Skript
 * rejects it elsewhere, and rejects it in void functions too).
 */
export function returnValue(value: Value): Stmt {
  return withLoc({ kind: "return", value: toExpr(value) });
}
