import type { Expr, SourceLoc } from "../../ast.js";

export type ChoicesStmt =
  // One chat line of clickable labels. ENGINE-ONLY: Skript has no
  // syntax for a text that answers to a click without a command. The
  // click arrives in the builtin extension event "choice" (./api.ts).
  {
    kind: "sendChoices";
    target: Expr;
    id: string;
    choices: readonly { key: string; label: Expr }[];
    seconds: Expr;
    loc?: SourceLoc;
  };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: never;
  cond: never;
  stmt: ChoicesStmt;
  top: never;
}
