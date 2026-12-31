import type { Expr, SourceLoc } from "../../ast.js";

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  // How many blocks the last fillBlocks changed. ENGINE-ONLY, like the statement.
  expr: { kind: "lastFillCount" };
  cond: never;
  // ENGINE-ONLY: Skript's `set all blocks within ... to ...` always
  // updates the neighbours, loads missing chunks while the server
  // waits, and does not tell how much it changed.
  stmt: {
    kind: "fillBlocks";
    from: Expr;
    to: Expr;
    item: Expr;
    physics: boolean;
    loc?: SourceLoc;
  };
  top: never;
}
