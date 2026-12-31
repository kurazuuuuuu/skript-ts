import type { Cond } from "../../ast.js";
import type { CondLike, Value } from "../../builder.js";
import { toCond, toExpr } from "../../builder.js";

// ---------------------------------------------------------------------------
// Core language (phase 11): comparisons, logic, arithmetic
//
// Comparisons mirror Skript's compare condition, as verified
// against the real Skript 2.17.1 in the sandbox: text equality is
// case-insensitive, values of different types are never equal (a
// number is never equal to its text form), a value with no value
// (e.g. an unset variable) is not equal to anything — not even to
// another unset value — and only numbers can be ordered (ordering
// a text is always false). Negated forms ("is not ...") are exact
// boolean negations of the positive form, including for values
// that cannot be compared at all.
//
// Arithmetic mirrors Skript's arithmetic expression plus its mod()
// function: operands must both be numbers, except that "+" over
// two texts concatenates them; any other type combination yields
// no value. A MISSING operand is different from a wrong-typed one
// (phase-13 probes): for the four infix operators it counts as 0
// when the other side is a number (unset + 100 is 100, unset * 2
// is 0); with a text/boolean partner or both sides missing the
// result has no value, and mod() never substitutes (a missing
// operand makes it valueless). Division is real division (7 / 2
// is 3.5, 1 / 0 is Infinity); remainder is the mathematical
// modulo — the result takes the divisor's sign (remainder(-1, 10)
// is 9) and is NaN for a zero divisor.
// ---------------------------------------------------------------------------

/** Construct an inequality condition: the negation of equals(). */
export function notEquals(left: Value, right: Value): Cond {
  return { kind: "notEquals", left: toExpr(left), right: toExpr(right) };
}

/** Construct a greater-than condition (numbers only; false for anything else). */
export function greaterThan(left: Value, right: Value): Cond {
  return { kind: "greaterThan", left: toExpr(left), right: toExpr(right) };
}

/** Construct a greater-than-or-equal condition (numbers only; false for anything else). */
export function greaterOrEqual(left: Value, right: Value): Cond {
  return { kind: "greaterOrEqual", left: toExpr(left), right: toExpr(right) };
}

/** Construct a less-than condition (numbers only; false for anything else). */
export function lessThan(left: Value, right: Value): Cond {
  return { kind: "lessThan", left: toExpr(left), right: toExpr(right) };
}

/** Construct a less-than-or-equal condition (numbers only; false for anything else). */
export function lessOrEqual(left: Value, right: Value): Cond {
  return { kind: "lessOrEqual", left: toExpr(left), right: toExpr(right) };
}

function combine(kind: "and" | "or", conds: readonly CondLike[]): Cond {
  if (conds.length < 2) {
    throw new RangeError(`${kind}() needs at least two conditions`);
  }
  let acc: Cond = toCond(conds[0]!);
  for (let i = 1; i < conds.length; i++) {
    acc =
      kind === "and"
        ? { kind: "and", left: acc, right: toCond(conds[i]!) }
        : { kind: "or", left: acc, right: toCond(conds[i]!) };
  }
  return acc;
}

/** Construct an and condition: every given condition holds. Boolean expressions are accepted and lower to `is true`. */
export function and(...conds: CondLike[]): Cond {
  return combine("and", conds);
}

/** Construct an or condition: at least one of the given conditions holds. Boolean expressions are accepted and lower to `is true`. */
export function or(...conds: CondLike[]): Cond {
  return combine("or", conds);
}

/** Construct a not condition: the given condition does not hold. A boolean expression is accepted and lowers to `is true` first. */
export function not(cond: CondLike): Cond {
  return { kind: "not", cond: toCond(cond) };
}
