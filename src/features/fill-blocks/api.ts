import type { ItemExprInput, NumExpr, PlaceExprInput, Stmt } from "../../ast.js";
import { withLoc } from "../../builder.js";

// ---------------------------------------------------------------------------
// Filling a box in one step (ENGINE-ONLY). docs/reference/fill-blocks.md
// has the limit, and what happens to chunks that are not loaded.
// ---------------------------------------------------------------------------

export interface FillBlocksOptions {
  /**
   * Whether the blocks around each change react, as with setBlockAt
   * (default true). false is many times faster: water stays, torches hang on.
   */
  physics?: boolean;
}

/**
 * Construct a fill-blocks statement (engine-only): write an item's material
 * to every block between two corners, both included, in either order. It
 * changes nothing when the box is over the limit or a chunk of it is not
 * loaded. lastFillCount() reads how many blocks changed.
 */
export function fillBlocks(
  from: PlaceExprInput,
  to: PlaceExprInput,
  item: ItemExprInput,
  options: FillBlocksOptions = {},
): Stmt {
  return withLoc({ kind: "fillBlocks", from, to, item, physics: options.physics ?? true });
}

/** Construct a last-fill-count expression (engine-only): how many blocks the most recent fillBlocks on this server changed. */
export function lastFillCount(): NumExpr {
  return { kind: "lastFillCount" } as NumExpr;
}
