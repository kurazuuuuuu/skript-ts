import type { Expr, SourceLoc } from "../../ast.js";

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: never;
  cond: never;
  // Suspends the trigger like `wait`. ENGINE-ONLY: Skript has no syntax
  // for loading a chunk in the background; whatever needs one there
  // loads it while the server waits.
  stmt: {
    kind: "loadChunk";
    location: Expr;
    radius: number;
    keepSeconds: number;
    loc?: SourceLoc;
  };
  top: never;
}
