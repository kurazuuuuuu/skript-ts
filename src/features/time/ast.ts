import type { Expr } from "../../ast.js";

/** Represents a wait duration unit (phase 12). */
export type TimeUnit = "ticks" | "seconds" | "minutes";

/**
 * A timespan literal unit (phase 23). Months are 30 days and years
 * 365 days (the original's fixed lengths, probed through its printed
 * forms).
 */
export type TimespanUnit = TimeUnit | "hours" | "days" | "weeks" | "months" | "years";

export type TimeExpr =
  // A timespan is a duration stored as whole milliseconds. Literals
  // quantize by rounding to the nearest millisecond (0.0015 seconds is
  // 2 ms); months are 30 days and years 365 days (the original's fixed
  // lengths). Timespan arithmetic and comparisons ride the existing
  // arith / comparison nodes; their rules live with the engine's
  // evalArith. A missing operand counts as zero of the partner's kind
  // (for multiplication, as the number 0). The fishing wait-time /
  // bite-time expressions read the current fishing event's hook
  // (timespans); the approach-angle expressions read plain numbers
  // (degrees). All three are event values like fishingHook: no value
  // outside fishing events.
  | { kind: "timespan"; amount: number; unit: TimespanUnit }
  // Dates and the current time (feedback C3): a date is an
  // instant in time (epoch milliseconds in the engine). now is
  // the moment the expression evaluates; unixTimestamp reads a
  // date as whole seconds since the epoch; dateFromUnix builds
  // a date back from those seconds; difference yields the
  // absolute gap between two dates as a timespan (and, like the
  // original, the numeric / timespan differences of its other
  // operand pairings). Date arithmetic (+/- a timespan) rides
  // the phase-11 arith nodes. All semantics were probed against
  // the real Skript 2.17.1 (see the reference's dates section).
  | { kind: "now" }
  | { kind: "unixTimestamp"; date: Expr }
  | { kind: "dateFromUnix"; seconds: Expr }
  | { kind: "difference"; left: Expr; right: Expr };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: TimeExpr;
  cond: never;
  stmt: never;
  top: never;
}
