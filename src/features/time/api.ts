import type { DateExpr, DateExprInput, Expr, NumArg, NumExpr, TimespanExpr } from "../../ast.js";
import { toNumExpr } from "../../builder.js";
import type { TimespanUnit } from "./ast.js";

export type { TimeUnit, TimespanUnit } from "./ast.js";

// ---------------------------------------------------------------------------
// Core language (phase 23): timespan values and the fishing
// wait / bite / angle expressions
//
// A timespan is a duration stored as whole milliseconds; literal amounts round
// to the nearest millisecond, months are 30 days and years 365 days. Composite
// durations are composed with plus(); there is no dynamic `<number> <unit>`
// literal in the original, so a variable amount times a unit timespan (for
// example times(num(3), timespan(1, "seconds"))) builds one from a number.
// Arithmetic and comparisons ride the phase-11 arith/comparison builders with
// timespan rules (see the engine's evalArith). waitFor is the original's
// `wait <timespan>` form, accepting a variable or an arithmetic result. The
// fishing expressions are event values of fishing events (before lure: wait
// 5-30 seconds by hook roll between min and max, bite time 0 until a fish
// approaches, approach angles 0 and 360 degrees) and their setters write the
// current hook.
// ---------------------------------------------------------------------------

const TIMESPAN_UNITS: ReadonlySet<string> = new Set([
  "ticks",
  "seconds",
  "minutes",
  "hours",
  "days",
  "weeks",
  "months",
  "years",
]);

/** Builds a timespan literal (phase 23). The amount must be finite and non-negative; unit must be one of the timespan units. */
export function timespan(amount: number, unit: TimespanUnit): TimespanExpr {
  if (!Number.isFinite(amount) || amount < 0 || !TIMESPAN_UNITS.has(unit)) {
    throw new RangeError(`invalid timespan literal: ${amount} ${String(unit)}`);
  }
  return { kind: "timespan", amount, unit } as TimespanExpr;
}

// ---------------------------------------------------------------------------
// Core language (feedback C3): dates — the current time, unix
// timestamps and differences between times
//
// A date is an instant in time with millisecond precision.
// now() is the moment the expression evaluates (the original's
// `now`); a date prints in the original's configured date
// format and stores in variables like any other value.
// unixTimestamp(date) reads a date as seconds since the unix
// epoch (a fractional number — the milliseconds ride along as
// the fraction), and dateFromUnix(seconds) (the original's
// `unix date of ...`) builds the date back; the pair
// round-trips at millisecond precision.
// differenceBetween(a, b) is the original's `difference
// between ... and ...`: two dates yield the absolute gap as a
// timespan, two timespans yield a timespan, two numbers yield a
// number; any other pairing has no value. A date plus or minus
// a timespan (the phase-11 plus / minus builders) is the date
// shifted by that span — asymmetrically: a timespan plus a
// date, a date minus a date and a date plus a number all have
// no value in the original. Shifting is how deadlines are
// written:
// store plus(now(), timespan(90, "seconds")), then read the
// remaining time as differenceBetween(deadline, now()).
// ---------------------------------------------------------------------------

/** The current date and time (feedback C3): the moment this expression evaluates. */
export function now(): DateExpr {
  return { kind: "now" } as DateExpr;
}

/** A date as seconds since the unix epoch, fractional at millisecond precision (feedback C3); a non-date operand has no value. */
export function unixTimestamp(date: DateExprInput): NumExpr {
  return { kind: "unixTimestamp", date } as NumExpr;
}

/** The date at the given number of seconds since the unix epoch (feedback C3); a non-number operand has no value. */
export function dateFromUnix(seconds: NumArg): DateExpr {
  return { kind: "dateFromUnix", seconds: toNumExpr(seconds) } as DateExpr;
}

/** The absolute difference between two dates (a timespan), two timespans, or two numbers (feedback C3); other pairings have no value. */
export function differenceBetween(left: Expr, right: Expr): TimespanExpr {
  return { kind: "difference", left, right } as TimespanExpr;
}
