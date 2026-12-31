import type { AnyListExpr, Expr, SourceLoc } from "../../ast.js";

export type ListsExpr =
  // Core-language list support (phase 12): the whole list {name::*}
  // as a value (its entries in iteration order), and its size.
  | { kind: "variableList"; name: string }
  | { kind: "listSize"; list: Expr }
  // Core-language list sorting (feedback C5): `sorted <list>`.
  // Probed against the real Skript 2.17.1 by the coordinator:
  // homogeneous lists only — all-number lists sort ascending
  // numerically, all-text lists sort ascending case-insensitively;
  // anything else — mixed types, items, players, empty — yields
  // no value.
  | { kind: "sortedList"; list: Expr }
  | { kind: "localVariableList"; name: string };

export type ListsStmt =
  // Core-language list statements and control flow (phase 12).
  // listAdd appends at the smallest unused positive integer index;
  // listRemove deletes the first matching entry (in iteration
  // order); deleteVar removes a variable, one list entry, or a
  // whole list; the loops expose loopValue (and list loops also
  // loopIndex); while accepts leaf conditions only (the builder
  // enforces it — a while head has no control-flow lowering);
  // wait suspends the rest of the trigger for the duration.
  | { kind: "listAdd"; list: AnyListExpr; value: Expr; loc?: SourceLoc }
  | { kind: "listRemove"; list: AnyListExpr; value: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: ListsExpr;
  cond: never;
  stmt: ListsStmt;
  top: never;
}
