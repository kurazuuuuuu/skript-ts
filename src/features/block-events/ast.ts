export type BlockEventsEvent = "blockBreak" | "blockPlace" | "rightClick" | "leftClick";

export type BlockEventsExpr =
  // Core-language event value (phase 16): the entity a right
  // click interacted with. No value for block or air clicks.
  { kind: "clickedEntity" };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: BlockEventsEvent;
  expr: BlockEventsExpr;
  cond: never;
  stmt: never;
  top: never;
}
