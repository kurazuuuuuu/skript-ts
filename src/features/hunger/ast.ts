import type { Expr, SourceLoc } from "../../ast.js";

export type HungerEvent = "regain" | "foodChange" | "exhaust";

// Units are those of healthOf and foodLevelOf: hearts and drumsticks, half
// the points of the server. Exhaustion is as the server counts it.
export type HungerExpr =
  | { kind: "regainAmount" }
  | { kind: "regainReason" }
  | { kind: "foodChange" }
  | { kind: "exhaustionOf"; target: Expr }
  | { kind: "nutritionOf"; target: Expr };

export type HungerCond = { kind: "eatingFood" };

export type HungerStmt =
  | { kind: "setRegainAmount"; value: Expr; loc?: SourceLoc }
  | { kind: "setExhaustion"; target: Expr; value: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: HungerEvent;
  expr: HungerExpr;
  cond: HungerCond;
  stmt: HungerStmt;
  top: never;
}
