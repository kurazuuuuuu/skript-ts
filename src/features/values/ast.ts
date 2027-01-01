import type { Expr, SourceLoc } from "../../ast.js";

export type ValuesExpr =
  | { kind: "player" }
  | { kind: "eventPlayer" }
  | { kind: "argument"; index: number }
  | { kind: "string"; value: string }
  | { kind: "number"; value: number }
  | { kind: "boolean"; value: boolean }
  // An item type name as written. `loc` (when captured) is the
  // item() call site: like every `loc` field it is stripped from
  // the IR and ignored by the emitter, but the build uses it to
  // point unknown-name warnings at the TypeScript source.
  | { kind: "item"; name: string; loc?: SourceLoc }
  | { kind: "format"; parts: readonly (string | Expr)[] }
  // The value when it has one, the fallback when it has none
  // (feedback #9): Skript's own `x otherwise y`, probed on
  // 2.17.1 — the value expression is evaluated once either way.
  | { kind: "otherwise"; value: Expr; fallback: Expr };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: ValuesExpr;
  cond: never;
  stmt: never;
  top: never;
}
