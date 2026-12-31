import type { Expr } from "../../ast.js";

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: { kind: "surfaceY"; x: Expr; z: Expr; world?: Expr } | { kind: "biomeOf"; target: Expr };
  cond: never;
  stmt: never;
  top: never;
}
