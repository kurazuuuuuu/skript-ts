import type { AnyListExpr, Expr, ListExpr, LocalListExpr, NumExpr, Stmt } from "../../ast.js";
import type { Value } from "../../builder.js";
import { toExpr, withLoc } from "../../builder.js";

/** Construct a whole local-list expression ({_name::*}). */
export function localList(name: string): LocalListExpr {
  if (typeof name !== "string" || name.trim() === "") {
    throw new RangeError("local list name must be a non-empty string");
  }
  return { kind: "localVariableList", name };
}

// ---------------------------------------------------------------------------
// Core language (phase 12): list variables, more loops, while, wait
//
// List semantics mirror the real Skript 2.17.1, verified against
// the sandbox server with hand-written probe scripts (see the
// development log): a list variable {name::*} holds entries under
// indices addressed by their string form — a number and a numeric
// text are the same index (an entry set through a numeric
// expression index reads back through the text "5") — and text
// indices are case-insensitive. Iteration visits text indices
// first (numeric texts by value, then alphabetically), then
// numeric indices in ascending order. Adding appends at the
// smallest unused positive integer index; deleting an entry
// leaves a hole (no renumbering); removing a value deletes only
// the first matching entry. A list used as text reads
// "a, b and c" (two entries: "a and b"); an empty list — like
// any missing value inside a string — reads <none>. size of an
// unset list is 0.
//
// Loops: loopList exposes loopValue() and loopIndex(); loopTimes
// and loopRange expose loopValue() only (the counter / the current
// number) — Skript rejects loop-index in them ("There's no loop
// that matches 'loop-index'"), so loopIndex() outside a list loop
// is an invalid program in this subset. A range runs from the
// first bound to the second, in whichever direction that is.
//
// wait suspends the rest of the trigger: statements after it —
// including the rest of enclosing if branches, the remaining loop
// iterations, and statements after the loop — run once the
// duration has passed, in order (Skript's continuation semantics,
// verified by timed probes). Durations may be fractional.
// ---------------------------------------------------------------------------

/** Construct a whole-list expression: the entries of {name::*} in iteration order. */
export function listVar(name: string): ListExpr {
  if (typeof name !== "string" || name.trim() === "") {
    throw new RangeError("list variable name must be a non-empty string");
  }
  return { kind: "variableList", name };
}

/**
 * Construct a whole memory-only list expression (feedback #7):
 * listVar() under the name "-{name}", so its entries — the
 * {name::index} keys of memoryVar(name, index) — are never
 * saved, exactly as memoryVar() itself is not (see there).
 * Emits {-name::*}; probed against Skript 2.17.1 (whole-list
 * reads and size of a "-" list work like any list's).
 */
export function memoryList(name: string): ListExpr {
  if (typeof name !== "string" || name.trim() === "") {
    throw new RangeError("memory list name must be a non-empty string");
  }
  if (name.startsWith("-")) {
    throw new RangeError(
      'memory list name must not start with "-": memoryList adds the prefix itself',
    );
  }
  return { kind: "variableList", name: `-${name}` };
}

/**
 * Construct a list-size expression: the number of entries in the
 * list (0 when unset). Accepts a list variable or any list-valued
 * expression (phase 28: draggedSlots()).
 */
export function listSize(list: Expr): NumExpr {
  return { kind: "listSize", list } as NumExpr;
}

/**
 * Construct a sorted-list expression: the list's entries sorted
 * ascending (feedback C5). Homogeneous lists only, as probed
 * against the real Skript 2.17.1: numbers sort numerically,
 * texts sort case-insensitively; a mixed list, a list of other
 * types, or an empty list yields no value.
 */
export function sortedList(list: Expr): Expr {
  return { kind: "sortedList", list };
}

/** Construct a list-add statement: append the value at the smallest unused positive integer index. */
export function listAdd(list: AnyListExpr, value: Value): Stmt {
  return withLoc({ kind: "listAdd", list, value: toExpr(value) });
}

/** Construct a list-remove statement: delete the first entry (in iteration order) equal to the value. */
export function listRemove(list: AnyListExpr, value: Value): Stmt {
  return withLoc({ kind: "listRemove", list, value: toExpr(value) });
}
