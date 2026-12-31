export type PlayerEventsEvent =
  | "join"
  | "firstJoin"
  | "quit"
  | "chat"
  | "respawn"
  | "bedEnter"
  | "bedLeave"
  | "consume"
  | "craft"
  | "toggleSneak"
  | "swapHand";

export type PlayerEventsExpr = { kind: "chatMessage" };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: PlayerEventsEvent;
  expr: PlayerEventsExpr;
  cond: never;
  stmt: never;
  top: never;
}
