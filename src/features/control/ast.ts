import type { Cond, Expr, SourceLoc, Stmt } from "../../ast.js";
import type { TimeUnit } from "../time/ast.js";

export type ControlExpr =
  | { kind: "loopPlayer" }
  // Loop expressions (phase 12): the element a list loop is
  // visiting (in times/range loops, the current number; in player
  // loops, the player), and the index of a list loop (a number or
  // a text). loopIndex has no value outside list loops — Skript
  // rejects it there at parse time.
  | { kind: "loopValue" }
  | { kind: "loopIndex" };

export type ControlStmt =
  | { kind: "if"; cond: Cond; then: readonly Stmt[]; else?: readonly Stmt[]; loc?: SourceLoc }
  | { kind: "loopPlayers"; body: readonly Stmt[]; loc?: SourceLoc }
  | { kind: "stop"; loc?: SourceLoc }
  | { kind: "loopList"; list: Expr; body: readonly Stmt[]; loc?: SourceLoc }
  | { kind: "loopTimes"; count: Expr; body: readonly Stmt[]; loc?: SourceLoc }
  | { kind: "loopRange"; from: Expr; to: Expr; body: readonly Stmt[]; loc?: SourceLoc }
  | { kind: "while"; cond: Cond; body: readonly Stmt[]; loc?: SourceLoc }
  | { kind: "wait"; amount: Expr; unit: TimeUnit; loc?: SourceLoc }
  // waitFor suspends for a timespan-valued expression — the
  // original's `wait <timespan>` form (probed). The fishing setters
  // write the current fishing event's hook and are no-ops outside
  // fishing events.
  | { kind: "waitFor"; value: Expr; loc?: SourceLoc };

export type ControlTopLevel =
  // A periodical trigger (phase 18): `every <amount> <unit>:`,
  // Skript's periodical event. The amount is a NUMBER LITERAL —
  // the original rejects expression periods at parse time
  // ("Can't understand this structure: every {_n} seconds"), so
  // the builder takes a plain number (fractional amounts are
  // fine: `every 2.5 seconds` parses and fires on cadence).
  // Semantics probed against the real Skript 2.17.1: the first
  // firing happens one full period after the script loads, and
  // a reload re-anchors the schedule (the old firing is dropped,
  // the next comes one period after the reload). The body runs
  // with no event context, like a function body: there is no
  // player or event value, only globals and the body's locals.
  { kind: "periodical"; amount: number; unit: TimeUnit; body: readonly Stmt[]; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: ControlExpr;
  cond: never;
  stmt: ControlStmt;
  top: ControlTopLevel;
}
