import type { Expr, ScalarVarExpr, SourceLoc, VarTarget } from "../../ast.js";

export type VariablesExpr =
  // Multi-level indices (ext-varindex): `indices` is set ONLY when
  // there are two or more index segments ({name::%a%::%b%}); a single
  // segment keeps the legacy `index` field and no segment keeps
  // neither, so existing AST/IR for variable(name) and
  // variable(name, index) stays byte-identical.
  | { kind: "variable"; name: string; index?: Expr; indices?: readonly Expr[] }
  // Core-language local variables (phase 13): {_name} / {_name::%i%}
  // and the whole local list {_name::*}. Locals live in the current
  // trigger's frame — every event/command body has one, and every
  // function call gets a fresh one (function parameters ARE locals,
  // bound by name). Verified against the real Skript 2.17.1: frames
  // are isolated in both directions and fresh on every call.
  | { kind: "localVariable"; name: string; index?: Expr; indices?: readonly Expr[] };

export type VariablesCond =
  // Presence condition (feedback T3 / C4): `<expr> is set` — a
  // leaf condition with the native negated form `<expr> is not
  // set`, usable in whileLoop heads. Probed against the real
  // Skript 2.17.1 by the coordinator: both forms parse and behave
  // correctly for local variables, global variables, AND
  // function-call results — a function that returns nothing
  // yields "not set", one that returns a value yields "set".
  // Presence is about having a value at all, not about its
  // content: a set-but-empty text "" IS set (it is a real value);
  // only genuine absence (an unset variable, a deleted variable,
  // a call with no return) is not set.
  { kind: "isSet"; target: Expr };

export type VariablesStmt =
  | { kind: "setVar"; variable: VarTarget; value: Expr; loc?: SourceLoc }
  | { kind: "addVar"; variable: ScalarVarExpr; value: Expr; loc?: SourceLoc }
  | { kind: "removeVar"; variable: ScalarVarExpr; value: Expr; loc?: SourceLoc }
  | { kind: "deleteVar"; target: VarTarget; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: VariablesExpr;
  cond: VariablesCond;
  stmt: VariablesStmt;
  top: never;
}
