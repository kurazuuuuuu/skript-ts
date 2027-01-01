import type { Expr, SourceLoc } from "../../ast.js";

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  // The block state at a place, as text such as
  // "minecraft:oak_log[axis=x]". ENGINE-ONLY, like the statement
  // below: a script using this has no .sk form.
  expr: { kind: "blockDataOf"; location: Expr };
  cond: never;
  // ENGINE-ONLY, like the expression: write a block state given
  // as text, as `setblock ...[axis=x]` or setBlockAt would, but
  // with the state of one block kept and no command needed.
  stmt: {
    kind: "setBlockData";
    location: Expr;
    data: Expr;
    physics: boolean;
    loc?: SourceLoc;
  };
  top: never;
}
