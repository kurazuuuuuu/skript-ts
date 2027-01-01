import type { Expr } from "../../ast.js";

export type ContainersExpr =
  | { kind: "enderChestOf"; target: Expr }
  | { kind: "itemsIn"; inventory: Expr }
  // Engine-only: Skript 2.17.1 reads a shulker box in hand as an
  // inventory, but has nothing for bundles.
  | { kind: "contentsOf"; item: Expr }
  | { kind: "withContents"; base: Expr; items?: readonly Expr[]; list?: Expr };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: ContainersExpr;
  cond: never;
  stmt: never;
  top: never;
}
