export type BlockEventsEvent = "blockBreak" | "blockPlace" | "rightClick" | "leftClick";

export type BlockEventsExpr =
  // Core-language event value (phase 16): the entity a right
  // click interacted with. No value for block or air clicks.
  | { kind: "clickedEntity" }
  // The hand of a click event, "main" or "off". Engine-only:
  // Skript's click event has no hand among its values.
  | { kind: "clickedHand" };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: BlockEventsEvent;
  expr: BlockEventsExpr;
  cond: never;
  stmt: never;
  top: never;
}
