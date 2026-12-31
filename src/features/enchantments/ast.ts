import type { Expr, ScalarVarExpr, SourceLoc } from "../../ast.js";

export type EnchantmentsExpr =
  | { kind: "itemWithEnchantment"; base: Expr; enchant: string; level: number }
  | { kind: "enchantmentLevelOf"; target: Expr; enchant: string }
  | { kind: "enchantmentsOf"; target: Expr };

export type EnchantmentsStmt =
  | { kind: "enchantItem"; target: ScalarVarExpr; enchant: string; level: number; loc?: SourceLoc }
  | {
      kind: "enchantSlot";
      inventory: Expr;
      slot: Expr;
      enchant: string;
      level: number;
      loc?: SourceLoc;
    };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: EnchantmentsExpr;
  cond: never;
  stmt: EnchantmentsStmt;
  top: never;
}
