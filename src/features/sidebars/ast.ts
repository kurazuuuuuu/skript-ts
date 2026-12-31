import type { Expr, SourceLoc } from "../../ast.js";

export type SidebarsExpr =
  // Per-player sidebars (feedback D): ENGINE-ONLY. Skript core
  // has no sidebar / scoreboard-objective syntax (those forms
  // belong to addons), so there is no .sk form. sidebarTitle /
  // sidebarLine / sidebarLineCount read back the sidebar the
  // engine currently shows the target player: the title text,
  // the 1-based line's text, and the line count — each with no
  // value when the player has no sidebar (or the line index is
  // out of range, or the target is not a player).
  | { kind: "sidebarTitle"; target: Expr }
  | { kind: "sidebarLine"; target: Expr; index: Expr }
  | { kind: "sidebarLineCount"; target: Expr };

export type SidebarsCond =
  // Per-player sidebars (feedback D): ENGINE-ONLY leaf
  // condition — the target player currently has a sidebar set
  // by setSidebar. False for a non-player target.
  { kind: "hasSidebar"; target: Expr };

export type SidebarsStmt =
  // Per-player sidebars (feedback D): ENGINE-ONLY statements.
  // setSidebar replaces the target player's whole sidebar
  // (title + lines, at most 15 lines kept); clearSidebar
  // removes it and restores the main scoreboard.
  | { kind: "setSidebar"; target: Expr; title: Expr; lines: readonly Expr[]; loc?: SourceLoc }
  | { kind: "clearSidebar"; target: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: SidebarsExpr;
  cond: SidebarsCond;
  stmt: SidebarsStmt;
  top: never;
}
