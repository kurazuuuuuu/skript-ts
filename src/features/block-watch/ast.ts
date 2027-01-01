/** All engine-only: Skript has no event for any block that changes, for crafters or for campfires. */
export type BlockWatchEvent = "blockChange" | "crafterCraft" | "campfireCook";

export type BlockWatchExpr =
  // Why the block of a blockChange event changes: a BlockChangeCause as a text.
  | { kind: "changeCause" }
  // The block it comes from: the piston, the liquid, the fire, the dispenser.
  | { kind: "changeSource" };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: BlockWatchEvent;
  expr: BlockWatchExpr;
  cond: never;
  stmt: never;
  top: never;
}
