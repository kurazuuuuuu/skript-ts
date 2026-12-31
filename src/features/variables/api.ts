import type {
  Cond,
  Expr,
  LocalVariableExpr,
  ScalarVarExpr,
  Stmt,
  VarTarget,
  VariableExpr,
} from "../../ast.js";
import type { Value } from "../../builder.js";
import { toExpr, withLoc } from "../../builder.js";
import { bool, num, str } from "../values/api.js";

/**
 * Construct a variable expression, optionally indexed.
 * With two or more indices this is a multi-level variable
 * ({name::%a%::%b%}); each segment is converted by the usual
 * index rules (a player segment keys by UUID in the engine).
 * Zero/one index keeps the exact legacy AST/IR shape.
 */
export function variable(name: string, ...indices: Expr[]): VariableExpr {
  if (indices.length === 0) return { kind: "variable", name };
  if (indices.length === 1) return { kind: "variable", name, index: indices[0] };
  return { kind: "variable", name, indices };
}

/**
 * Construct a memory-only variable expression (feedback #7): the
 * same node as variable(), under the name "-{name}". A Skript
 * variable whose name starts with "-" is never written to
 * variables.csv (probed against the real Skript 2.17.1 with the
 * default configuration: after a shutdown the file holds the
 * plain variable but not the "-" one, and after a restart the
 * "-" value reads as not set while the plain one survives;
 * `/skript reload` keeps it). The engine mirrors this: keys
 * starting with "-" are kept in memory only and never reach
 * variables.json, and changing one does not schedule a save.
 * So memoryVar() values live for the session — across script
 * reloads, gone at restart — in both runtimes, with the same
 * type as variable().
 */
export function memoryVar(name: string, ...indices: Expr[]): VariableExpr {
  if (typeof name !== "string" || name.trim() === "") {
    throw new RangeError("memory variable name must be a non-empty string");
  }
  if (name.startsWith("-")) {
    throw new RangeError(
      'memory variable name must not start with "-": memoryVar adds the prefix itself',
    );
  }
  return variable(`-${name}`, ...indices);
}

/**
 * Construct a local variable expression ({_name}), optionally
 * indexed ({_name::%index%}, multi-level {_name::%a%::%b%}).
 */
export function localVar(name: string, ...indices: Expr[]): LocalVariableExpr {
  if (typeof name !== "string" || name.trim() === "") {
    throw new RangeError("local variable name must be a non-empty string");
  }
  if (indices.length === 0) return { kind: "localVariable", name };
  if (indices.length === 1) return { kind: "localVariable", name, index: indices[0] };
  return { kind: "localVariable", name, indices };
}

/**
 * Construct an is-set condition: true when the target expression
 * HAS a value. Skript's form is `<expr> is set` (the native
 * negation `<expr> is not set` is used for not(...) and while
 * heads). Probed against the real Skript 2.17.1: both forms work
 * for local variables, global variables, and function-call
 * results — a function that returns nothing yields "not set",
 * one that returns a value yields "set". This answers feedback
 * C4's "is the variable set" need: it tests presence, not
 * content, so a variable holding an empty text "" is set, while
 * an unset or deleted variable is not. It is a leaf condition,
 * so it works in ifElse, in and/or/not logic, and as a
 * whileLoop head.
 */
export function isSet(target: Expr): Cond {
  return { kind: "isSet", target };
}

/** Construct a set-variable statement. The target may be a scalar or a whole list, global or local. */
export function set(variable: VarTarget, value: Value): Stmt {
  return withLoc({ kind: "setVar", variable, value: toExpr(value) });
}

/** Construct an add-variable statement. The target may be a global or a local scalar variable. */
export function add(variable: ScalarVarExpr, value: Value): Stmt {
  return withLoc({ kind: "addVar", variable, value: toExpr(value) });
}

/** Construct a remove-variable statement. The target may be a global or a local scalar variable. */
export function remove(variable: ScalarVarExpr, value: Value): Stmt {
  return withLoc({ kind: "removeVar", variable, value: toExpr(value) });
}

/**
 * Construct a delete statement: remove a variable, one list entry
 * (an indexed variable), or a whole list (a list variable — the
 * bare variable of the same name is a different node and stays).
 * Global and local targets both work.
 */
export function deleteVar(target: VarTarget): Stmt {
  return withLoc({ kind: "deleteVar", target });
}

// ---------------------------------------------------------------------------
// Typed variable handles (feedback E6 / E7): pure API sugar over
// the builders above. A handle centralizes the key construction
// for one variable name, so call sites stop repeating
// variable(name, player) / localVar(name) and the index slot can
// never drift between a write and a read-back. Handles build the
// exact same AST nodes as the underlying builders — there is no
// new AST, emitter or engine behavior.
//
// Values accepted by the writing methods are normalized locally:
// a string becomes str(), a number num(), a boolean bool(), and
// an Expr passes through unchanged.
// ---------------------------------------------------------------------------

/** A value a variable handle's writing methods accept: an expression, or a string / number / boolean literal. */
export type VarHandleValue = Expr | string | number | boolean;

function normalizeVarHandleValue(value: VarHandleValue): Expr {
  if (typeof value === "string") return str(value);
  if (typeof value === "number") return num(value);
  if (typeof value === "boolean") return bool(value);
  return value;
}

function requirePlayerVarName(name: string): string {
  // variable() itself performs no name validation; the handle
  // validates eagerly at construction so a typo fails at the
  // definition site, not at the first method call. The check is
  // the same non-empty-string rule localVar() / listVar() use.
  if (typeof name !== "string" || name.trim() === "") {
    throw new RangeError("variable name must be a non-empty string");
  }
  return name;
}

function requireLocalHandleName(name: string): string {
  // Same message localVar() throws, checked eagerly here.
  if (typeof name !== "string" || name.trim() === "") {
    throw new RangeError("local variable name must be a non-empty string");
  }
  return name;
}

/** Split a handle writing call's trailing arguments into extra indices + the final value. */
function splitIndicesAndValue(
  args: readonly unknown[],
  label: string,
): { indices: Expr[]; value: VarHandleValue } {
  if (args.length === 0) throw new RangeError(`${label} requires a value`);
  const indices = args.slice(0, -1) as Expr[];
  for (const idx of indices) {
    if (
      typeof idx !== "object" ||
      idx === null ||
      typeof (idx as { kind?: unknown }).kind !== "string"
    ) {
      throw new TypeError(`${label} extra indices must be expressions`);
    }
  }
  return { indices, value: args[args.length - 1] as VarHandleValue };
}

/**
 * A typed handle for one player-indexed global variable
 * ({name::%player%}): every method takes the player expression
 * that selects the slot. See playerVar().
 *
 * Multi-level form (ext-varindex): extra index expressions after
 * the player build {name::%player%::%extra%::...} — e.g.
 * `playerVar("xp").of(player(), str("mining"))`. The writing
 * methods take the extra indices before the value:
 * `set(player, skill, 100)`, `add(player, skill, 5)`,
 * `delete(player, skill)`.
 */
export interface PlayerVarHandle {
  /** Read one player's slot: variable(name, player, ...extraIndices). */
  of(player: Expr, ...extraIndices: Expr[]): VariableExpr;
  /** Set one player's slot: set(variable(name, player, ...extra), value). */
  set(player: Expr, value: VarHandleValue): Stmt;
  set(player: Expr, i1: Expr, value: VarHandleValue): Stmt;
  set(player: Expr, i1: Expr, i2: Expr, value: VarHandleValue): Stmt;
  set(player: Expr, i1: Expr, i2: Expr, i3: Expr, value: VarHandleValue): Stmt;
  /** Add to one player's slot: add(variable(name, player, ...extra), value). */
  add(player: Expr, value: VarHandleValue): Stmt;
  add(player: Expr, i1: Expr, value: VarHandleValue): Stmt;
  add(player: Expr, i1: Expr, i2: Expr, value: VarHandleValue): Stmt;
  add(player: Expr, i1: Expr, i2: Expr, i3: Expr, value: VarHandleValue): Stmt;
  /** Remove from one player's slot: remove(variable(name, player, ...extra), value). */
  remove(player: Expr, value: VarHandleValue): Stmt;
  remove(player: Expr, i1: Expr, value: VarHandleValue): Stmt;
  remove(player: Expr, i1: Expr, i2: Expr, value: VarHandleValue): Stmt;
  remove(player: Expr, i1: Expr, i2: Expr, i3: Expr, value: VarHandleValue): Stmt;
  /** Delete one player's slot: deleteVar(variable(name, player, ...extraIndices)). */
  delete(player: Expr, ...extraIndices: Expr[]): Stmt;
}

/**
 * Construct a player-variable handle (feedback E6):
 * playerVar("balance") centralizes the {balance::%player%} key
 * construction for a per-player value. The player index is the
 * per-player slot — in the engine the key is the player's UUID
 * (feedback B6), while under Skript the index expands per the
 * server's Skript configuration.
 */
export function playerVar(name: string): PlayerVarHandle {
  const validName = requirePlayerVarName(name);
  const target = (playerExpr: Expr, extra: readonly Expr[] = []): VariableExpr =>
    variable(validName, playerExpr, ...extra);
  const write =
    (op: "set" | "add" | "remove") =>
    (playerExpr: Expr, ...args: unknown[]): Stmt => {
      const { indices, value } = splitIndicesAndValue(args, `playerVar("${validName}").${op}`);
      const fn = op === "set" ? set : op === "add" ? add : remove;
      return fn(target(playerExpr, indices), normalizeVarHandleValue(value));
    };
  return {
    of: (playerExpr, ...extra) => target(playerExpr, extra),
    set: write("set") as PlayerVarHandle["set"],
    add: write("add") as PlayerVarHandle["add"],
    remove: write("remove") as PlayerVarHandle["remove"],
    delete: (playerExpr, ...extra) => deleteVar(target(playerExpr, extra)),
  };
}

/**
 * A typed handle for one local variable ({_name}) inside a
 * trigger or function frame. See localHandle().
 */
export interface LocalVarHandle {
  /** Read the local: localVar(name, ...indices) — no indices is the plain {_name}. */
  get(...indices: Expr[]): LocalVariableExpr;
  /** Set the local: set(localVar(name, ...extra), value) — extra indices precede the value. */
  set(value: VarHandleValue): Stmt;
  set(i1: Expr, value: VarHandleValue): Stmt;
  set(i1: Expr, i2: Expr, value: VarHandleValue): Stmt;
  set(i1: Expr, i2: Expr, i3: Expr, value: VarHandleValue): Stmt;
  /** Add to the local: add(localVar(name, ...extra), value). */
  add(value: VarHandleValue): Stmt;
  add(i1: Expr, value: VarHandleValue): Stmt;
  add(i1: Expr, i2: Expr, value: VarHandleValue): Stmt;
  add(i1: Expr, i2: Expr, i3: Expr, value: VarHandleValue): Stmt;
  /** Remove from the local: remove(localVar(name, ...extra), value). */
  remove(value: VarHandleValue): Stmt;
  remove(i1: Expr, value: VarHandleValue): Stmt;
  remove(i1: Expr, i2: Expr, value: VarHandleValue): Stmt;
  remove(i1: Expr, i2: Expr, i3: Expr, value: VarHandleValue): Stmt;
  /** Delete the local (or one indexed slot): deleteVar(localVar(name, ...indices)). */
  delete(...indices: Expr[]): Stmt;
}

/**
 * Construct a local-variable handle (feedback E7):
 * localHandle("total") centralizes the {_total} construction
 * inside a trigger or a defineFunction body, where locals are
 * the per-call frame's variables.
 */
export function localHandle(name: string): LocalVarHandle {
  const validName = requireLocalHandleName(name);
  const target = (indices: readonly Expr[] = []): LocalVariableExpr =>
    localVar(validName, ...indices);
  const write =
    (op: "set" | "add" | "remove") =>
    (...args: unknown[]): Stmt => {
      const { indices, value } = splitIndicesAndValue(args, `localHandle("${validName}").${op}`);
      const fn = op === "set" ? set : op === "add" ? add : remove;
      return fn(target(indices), normalizeVarHandleValue(value));
    };
  return {
    get: (...indices) => target(indices),
    set: write("set") as LocalVarHandle["set"],
    add: write("add") as LocalVarHandle["add"],
    remove: write("remove") as LocalVarHandle["remove"],
    delete: (...indices) => deleteVar(target(indices)),
  };
}
