import type { Expr } from "../../ast.js";

export type PermissionsCond =
  | { kind: "hasPermission"; target: Expr; permission: string }
  | { kind: "isOp"; target: Expr }
  | { kind: "isOnline"; target: Expr };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: never;
  cond: PermissionsCond;
  stmt: never;
  top: never;
}
