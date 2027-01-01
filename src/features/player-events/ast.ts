import type { Expr, SourceLoc } from "../../ast.js";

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

// The server's join / quit line (engine-only); no text: no line.
export type PlayerEventsStmt =
  | { kind: "setJoinMessage"; text?: Expr; loc?: SourceLoc }
  | { kind: "setQuitMessage"; text?: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: PlayerEventsEvent;
  expr: PlayerEventsExpr;
  cond: PlayerEventsCond;
  stmt: PlayerEventsStmt;
  top: never;
}
