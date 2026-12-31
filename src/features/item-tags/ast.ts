import type { Expr, ScalarVarExpr, SourceLoc } from "../../ast.js";

export type ItemTagsExpr =
  // Hidden item tags (feedback D): ENGINE-ONLY. Skript has no
  // PersistentDataContainer access, so there is no .sk form.
  // itemTag reads the tag stored under `key` in the item's
  // PersistentDataContainer (namespaced by the engine with the
  // plugin's own NamespacedKey): a text, number or boolean value,
  // or no value when the item carries no such tag (or is not an
  // item at all). Keys are validated at build time by the API:
  // lowercase [a-z0-9._-] only.
  { kind: "itemTag"; item: Expr; key: string };

export type ItemTagsCond =
  // Hidden item tags (feedback D): ENGINE-ONLY leaf condition —
  // the item carries a tag under `key` in its
  // PersistentDataContainer. False for a missing tag, an item
  // without meta, and a non-item value.
  { kind: "hasItemTag"; item: Expr; key: string };

export type ItemTagsStmt =
  // Hidden item tags (feedback D): ENGINE-ONLY statement — write
  // a tag into the PersistentDataContainer of the item a scalar
  // variable holds, mirroring setItemName (a variable with no
  // item value is left untouched). The value's runtime type
  // decides the stored PDC type: text -> STRING, number ->
  // DOUBLE, boolean -> BYTE (1/0); any other value is a no-op.
  { kind: "setItemTag"; target: ScalarVarExpr; key: string; value: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: ItemTagsExpr;
  cond: ItemTagsCond;
  stmt: ItemTagsStmt;
  top: never;
}
