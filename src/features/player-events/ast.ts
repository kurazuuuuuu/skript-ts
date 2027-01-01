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
  | "toggleSprint"
  | "swapHand";

export type PlayerEventsExpr = { kind: "chatMessage" };

export type PlayerEventsCond = { kind: "sprintStarts" };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: PlayerEventsEvent;
  expr: PlayerEventsExpr;
  cond: PlayerEventsCond;
  stmt: never;
  top: never;
}
