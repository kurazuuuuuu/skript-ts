import type {
  BlockExprInput,
  Cond,
  EntityExprInput,
  Expr,
  LocationExprInput,
  Stmt,
} from "../../ast.js";
import type { Value } from "../../builder.js";
import { ITEM_TAG_KEY_PATTERN, toExpr, withLoc } from "../../builder.js";

// ---------------------------------------------------------------------------
// Chunk tags (ext-console U2): ENGINE-ONLY
//
// The chunk counterpart of the hidden item tags above, with the
// same rules: values live in a PersistentDataContainer (here the
// chunk's own PDC, which Bukkit persists with the chunk in the
// world data — not in variables.json), Skript has no PDC access,
// keys are validated at build time (lowercase [a-z0-9._-] only),
// the engine namespaces every key with the plugin's own
// NamespacedKey ("skript-ts"), and the type mapping is identical
// (text -> STRING, number -> DOUBLE, boolean -> BYTE 1/0).
//
// The target is NOT a chunk value (the subset has no chunk type):
// it is a location or a block expression, and the chunk that
// contains it is the tag's home (an entity target resolves via
// its location). Access NEVER force-loads a chunk: a target in
// an unloaded chunk reads as no value / false and writes are
// no-ops, because Bukkit's chunk PDC is only available on loaded
// chunks. Deletion is the explicit deleteChunkTag statement.
// ---------------------------------------------------------------------------

/** Validate a chunk tag key at build time: same rule as item tag keys. */
function requireChunkTagKey(key: string): string {
  if (typeof key !== "string" || !ITEM_TAG_KEY_PATTERN.test(key)) {
    throw new RangeError(
      "chunk tag key must be a non-empty lowercase [a-z0-9._-] string: " + JSON.stringify(key),
    );
  }
  return key;
}

/**
 * Construct a set-chunk-tag statement (engine-only): write a
 * hidden tag into the PersistentDataContainer of the chunk
 * containing the target (a location or block expression). A
 * value that is not text / number / boolean, a non-location
 * target, and an unloaded chunk are all no-ops.
 */
export function setChunkTag(
  target: BlockExprInput | LocationExprInput | EntityExprInput,
  key: string,
  value: Value,
): Stmt {
  return withLoc({
    kind: "setChunkTag",
    target,
    key: requireChunkTagKey(key),
    value: toExpr(value),
  });
}

/** Construct a delete-chunk-tag statement (engine-only): remove a hidden tag from the chunk containing the target. */
export function deleteChunkTag(
  target: BlockExprInput | LocationExprInput | EntityExprInput,
  key: string,
): Stmt {
  return withLoc({ kind: "deleteChunkTag", target, key: requireChunkTagKey(key) });
}

/** Construct a chunk-tag expression (engine-only): the tag value on the chunk containing the target, or no value when absent / unloaded. */
export function chunkTag(
  target: BlockExprInput | LocationExprInput | EntityExprInput,
  key: string,
): Expr {
  return { kind: "chunkTag", target, key: requireChunkTagKey(key) };
}

/** Construct a has-chunk-tag condition (engine-only): the chunk containing the target carries a hidden tag under the key. */
export function hasChunkTag(
  target: BlockExprInput | LocationExprInput | EntityExprInput,
  key: string,
): Cond {
  return { kind: "hasChunkTag", target, key: requireChunkTagKey(key) };
}
