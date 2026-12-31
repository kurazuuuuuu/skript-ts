import type { Expr } from "../../ast.js";

export type ItemEventsEvent = "pickup" | "drop" | "entityPickup" | "entityDrop";

export type ItemEventsExpr = { kind: "droppedItemEntity" } | { kind: "itemOfEntity"; target: Expr };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: ItemEventsEvent;
  expr: ItemEventsExpr;
  cond: never;
  stmt: never;
  top: never;
}
