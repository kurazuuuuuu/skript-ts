import type { Expr, SourceLoc } from "../../ast.js";

/** A value a table entry may hold: a build-time scalar. */
export type TableValue = string | number | boolean;

/** The value type of a table, from its entries' scalar kind. */
export type TableValueType = "text" | "number" | "boolean";

export type TablesExpr =
  // One lookup in a table definition: the entry under the key
  // expression's string form (case-insensitive, numbers and
  // numeric texts unified — the variable-index rules), or no
  // value when the key is absent; with a fallback, the fallback
  // (Skript's `otherwise`) stands in for the miss instead.
  { kind: "tableGet"; name: string; key: Expr; fallback?: Expr };

export type TablesTopLevel =
  // A build-time read-only table definition (feedback #8): the
  // entries are written once at load — under Skript into the
  // memory-only {-name::*} variables by an `on load` trigger,
  // in the engine into a map allocated once per definition —
  // and every tableGet reads through that single store.
  {
    kind: "tableDef";
    name: string;
    entries: readonly (readonly [string, TableValue])[];
    valueType: TableValueType;
    loc?: SourceLoc;
  };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: TablesExpr;
  cond: never;
  stmt: never;
  top: TablesTopLevel;
}
