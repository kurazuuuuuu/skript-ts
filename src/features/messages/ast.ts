import type { Expr, SourceLoc } from "../../ast.js";

export type MessagesStmt =
  // The message of send / broadcast is any expression (phase 13
  // widened it from text-only): Skript's send effect takes
  // %objects%, so a function call or a variable can be sent
  // directly; string/format expressions still emit as quoted text.
  | { kind: "send"; target: Expr; message: Expr; loc?: SourceLoc }
  | { kind: "broadcast"; message: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: never;
  cond: never;
  stmt: MessagesStmt;
  top: never;
}
