import type { Expr, SourceLoc } from "../../ast.js";

export type CombatEventsEvent = "death" | "damage" | "projectileHit";

export type CombatEventsExpr =
  | { kind: "victim" }
  | { kind: "attacker" }
  | { kind: "damageAmount" }
  // What is left of the damage after armor, effects and absorption.
  | { kind: "finalDamage" }
  | { kind: "damageCause" };

export type CombatEventsStmt =
  | { kind: "setDamage"; value: Expr; loc?: SourceLoc }
  | { kind: "setFinalDamage"; value: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: CombatEventsEvent;
  expr: CombatEventsExpr;
  cond: never;
  stmt: CombatEventsStmt;
  top: never;
}
