import type { Cond, Expr, NumArg, NumExpr } from "../../ast.js";
import type { Value } from "../../builder.js";
import { toExpr, toNumExpr } from "../../builder.js";
import type { ArithOp } from "./ast.js";

export type { ArithOp, MathFn } from "./ast.js";

/** Construct an arithmetic expression from an operator and two operands. */
export function arith(op: ArithOp, left: Value, right: Value): Expr {
  return { kind: "arith", op, left: toExpr(left), right: toExpr(right) };
}

/** Construct an addition expression (or text concatenation, when both operands are texts). */
export function plus(left: Value, right: Value): Expr {
  return arith("+", left, right);
}

/** Construct a subtraction expression. */
export function minus(left: Value, right: Value): NumExpr {
  return arith("-", left, right) as NumExpr;
}

/** Construct a multiplication expression. */
export function times(left: Value, right: Value): NumExpr {
  return arith("*", left, right) as NumExpr;
}

/** Construct a division expression (real division; dividing by zero yields Infinity or NaN). */
export function dividedBy(left: Value, right: Value): NumExpr {
  return arith("/", left, right) as NumExpr;
}

/** Construct a remainder expression: the mathematical modulo (sign of the divisor; NaN for a zero divisor). */
export function remainder(left: Value, right: Value): NumExpr {
  return arith("mod", left, right) as NumExpr;
}

/**
 * Construct a random-number expression: a fresh real-valued draw
 * between the two bounds on every evaluation (there is no seed —
 * the draw is never reproducible). Reversed bounds are swapped;
 * a missing or non-number bound yields no value.
 */
export function randomNumber(min: Value, max: Value): NumExpr {
  return { kind: "randomNumber", min: toExpr(min), max: toExpr(max) } as NumExpr;
}

/**
 * Construct a random-integer expression: a fresh whole-number
 * draw on every evaluation, uniform over the whole numbers
 * inside the closed range — the lower bound fits up and the
 * upper bound fits down, so (1.5, 3.5) draws from {2, 3} and
 * (1, 3) from {1, 2, 3}; a range holding no whole number
 * (1.2, 1.8) yields no value. Reversed bounds are swapped.
 * A missing or non-number bound yields no value.
 */
export function randomInteger(min: Value, max: Value): NumExpr {
  return { kind: "randomInteger", min: toExpr(min), max: toExpr(max) } as NumExpr;
}

/**
 * Construct a chance condition: the draw succeeds with the given
 * probability, expressed as a fraction — chance(0.5) succeeds
 * half the time. (This is the original's own percent model: its
 * `50%` literal is the number 0.5.) A value of 1 or more always
 * succeeds; a missing or non-number value never does. Every
 * check draws again.
 */
export function chance(value: NumArg): Cond {
  return { kind: "chance", value: toNumExpr(value) };
}

/**
 * Construct a floor expression: the greatest whole number not
 * greater than the value (floor(-2.5) is -3). The result is a
 * whole number; a missing or non-number operand yields no value.
 */
export function floor(value: Value): NumExpr {
  return { kind: "math", fn: "floor", args: [toExpr(value)] } as unknown as NumExpr;
}

/**
 * Construct a ceiling expression: the smallest whole number not
 * less than the value (ceil(-2.5) is -2). The result is a whole
 * number; a missing or non-number operand yields no value.
 */
export function ceil(value: Value): NumExpr {
  return { kind: "math", fn: "ceil", args: [toExpr(value)] } as unknown as NumExpr;
}

/**
 * Construct a round expression. Without `places`, halves round
 * toward positive infinity (round(-2.5) is -2). With `places`,
 * the value is rounded at that many decimal digits, halves away
 * from zero (round(2.675, 2) is 2.68); a negative places count
 * rounds at the tens/hundreds place — see docs/reference.md for
 * the exact rules, including the places defaulting and the
 * whole-number pass-through. A missing or non-number value
 * yields no value.
 */
export function round(value: Value, places?: Value): NumExpr {
  return places === undefined
    ? ({ kind: "math", fn: "round", args: [toExpr(value)] } as unknown as NumExpr)
    : ({ kind: "math", fn: "round", args: [toExpr(value), toExpr(places)] } as unknown as NumExpr);
}

/**
 * Construct an absolute-value expression (abs(-0.5) is 0.5).
 * A missing or non-number operand yields no value.
 */
export function abs(value: Value): NumExpr {
  return { kind: "math", fn: "abs", args: [toExpr(value)] } as unknown as NumExpr;
}

/**
 * Construct a square-root expression (sqrt(2) is about 1.41;
 * the root of a negative value is NaN). A missing or
 * non-number operand yields no value.
 */
export function sqrt(value: Value): NumExpr {
  return { kind: "math", fn: "sqrt", args: [toExpr(value)] } as unknown as NumExpr;
}

/**
 * Construct a minimum expression over one or more values.
 * Only the numeric arguments compete — missing and non-number
 * arguments drop out silently; a NaN argument loses to any
 * non-NaN one, and if every argument is NaN the result is NaN.
 * With no numeric argument at all, the result has no value.
 * Skript rejects a zero-argument min() at parse time, so this
 * builder throws instead.
 */
export function min(...values: Value[]): NumExpr {
  if (values.length === 0) {
    throw new RangeError("min() needs at least one argument");
  }
  return { kind: "math", fn: "min", args: values.map(toExpr) } as unknown as NumExpr;
}

/**
 * Construct a maximum expression over one or more values.
 * The argument rules are min()'s: only numeric arguments
 * compete, NaN loses to any non-NaN argument, all-NaN yields
 * NaN, and no numeric argument yields no value. Skript rejects
 * a zero-argument max() at parse time, so this builder throws
 * instead.
 */
export function max(...values: Value[]): NumExpr {
  if (values.length === 0) {
    throw new RangeError("max() needs at least one argument");
  }
  return { kind: "math", fn: "max", args: values.map(toExpr) } as unknown as NumExpr;
}
