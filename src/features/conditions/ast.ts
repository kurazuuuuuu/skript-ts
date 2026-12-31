import type { Cond, Expr } from "../../ast.js";

export type ConditionsCond =
  // Core-language comparisons and logic (phase 11). The comparison
  // kinds mirror Skript's compare condition: text equality is
  // case-insensitive, values of different types are never equal,
  // and only numbers can be ordered. and/or are binary (the API
  // folds longer chains); not wraps any condition.
  | { kind: "equals"; left: Expr; right: Expr }
  | { kind: "notEquals"; left: Expr; right: Expr }
  | { kind: "greaterThan"; left: Expr; right: Expr }
  | { kind: "greaterOrEqual"; left: Expr; right: Expr }
  | { kind: "lessThan"; left: Expr; right: Expr }
  | { kind: "lessOrEqual"; left: Expr; right: Expr }
  | { kind: "and"; left: Cond; right: Cond }
  | { kind: "or"; left: Cond; right: Cond }
  | { kind: "not"; cond: Cond };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: never;
  cond: ConditionsCond;
  stmt: never;
  top: never;
}
