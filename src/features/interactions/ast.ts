import type { Expr, SourceLoc } from "../../ast.js";

/**
 * One property written to an interaction entity. The properties of a
 * statement are applied in list order, in both runtimes.
 */
export type InteractionProp =
  | { prop: "width" | "height"; value: Expr }
  | { prop: "responsive" | "persistent"; value: boolean }
  | { prop: "tag"; value: Expr };

export type InteractionsExpr =
  // The interactions carrying a scoreboard tag, in the chunks that are
  // loaded: every one, or the first one found.
  { kind: "interactionsTagged"; tag: Expr } | { kind: "interactionTagged"; tag: Expr };

export type InteractionsStmt =
  | { kind: "spawnInteraction"; at: Expr; props: readonly InteractionProp[]; loc?: SourceLoc }
  // Both leave anything that is not an interaction alone.
  | { kind: "setInteraction"; target: Expr; props: readonly InteractionProp[]; loc?: SourceLoc }
  | { kind: "removeInteraction"; target: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: InteractionsExpr;
  cond: never;
  stmt: InteractionsStmt;
  top: never;
}
