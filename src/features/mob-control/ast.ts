import type { Expr, SourceLoc } from "../../ast.js";

export type MobControlStmt =
  | { kind: "lookAt"; target: Expr; at: Expr; loc?: SourceLoc }
  | { kind: "moveTo"; target: Expr; to: Expr; speed: Expr; loc?: SourceLoc }
  // Without `victim` the mob drops its target.
  | { kind: "setTargetOf"; target: Expr; victim?: Expr; loc?: SourceLoc }
  // The time is a timespan: `invulnerability ticks` with a number is deprecated in Skript 2.17.1.
  | { kind: "setNoDamageTicks"; target: Expr; time: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: { kind: "distanceBetween"; left: Expr; right: Expr };
  cond: never;
  stmt: MobControlStmt;
  top: never;
}
