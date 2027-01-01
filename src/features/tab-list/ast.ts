import type { Expr, SourceLoc } from "../../ast.js";

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: never;
  cond: never;
  // The Tab player list (engine-only, like everything here):
  // the header/footer shown to the target, the target's name in
  // the list, resetting that name, and the target's relative
  // order in the list. A script using any of these has no .sk
  // form.
  stmt:
    | { kind: "setTabList"; target: Expr; header?: Expr; footer?: Expr; loc?: SourceLoc }
    | { kind: "setTabName"; target: Expr; name: Expr; loc?: SourceLoc }
    | { kind: "resetTabName"; target: Expr; loc?: SourceLoc }
    | { kind: "setTabOrder"; target: Expr; order: Expr; loc?: SourceLoc };
  top: never;
}
