import type { Expr, SourceLoc } from "../../ast.js";

export type SmeltingEvent = "smelt";

export type SmeltingExpr =
  // The smelted item (ext-events U1): the RESULT of a smelt
  // event (`smelted item` in the original — the source is the
  // header filter's slot, and the generic event-item there is
  // the furnace block in item form). No value outside smelt.
  { kind: "smeltedItem" };

export type SmeltingStmt =
  // The smelted-item write (ext-events U1): `set the smelted item
  // to <item>` inside an onSmelt handler rewrites the furnace
  // event's result (probed against the real Skript 2.17.1: the
  // rewritten item is what lands in the furnace's result slot).
  // Anywhere else it does nothing.
  { kind: "setSmeltedItem"; item: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: SmeltingEvent;
  expr: SmeltingExpr;
  cond: never;
  stmt: SmeltingStmt;
  top: never;
}
