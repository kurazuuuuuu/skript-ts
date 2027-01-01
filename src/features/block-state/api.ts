import type { PlaceExprInput, Stmt, TextExpr, TextExprInput } from "../../ast.js";
import { toExpr, withLoc } from "../../builder.js";

// ---------------------------------------------------------------------------
// Reading and writing a block's state (ENGINE-ONLY).
// docs/reference/block-state.md has the details, and what happens
// to fences, torches and doors when the blocks around a write
// react (the default).
// ---------------------------------------------------------------------------

export interface SetBlockDataOptions {
  /**
   * Whether the blocks around the change react, as with fillBlocks
   * (default true). The written block itself is not checked either
   * way: a torch over air stays until the block below it changes.
   */
  physics?: boolean;
}

/**
 * Construct a block-data expression (engine-only): the state of the
 * block at a place, in the form Paper's BlockData.getAsString()
 * prints, such as "minecraft:oak_log[axis=x]". No value when the
 * place has no value or no world.
 */
export function blockDataOf(location: PlaceExprInput): TextExpr {
  return { kind: "blockDataOf", location } as TextExpr;
}

/**
 * Construct a set-block-data statement (engine-only): write the
 * block named by a block-data text at a place, as
 * "minecraft:oak_log[axis=x]" or "oak_log" (the states left out
 * take their defaults). Text that names no block, or has no
 * value, changes nothing and warns once in the server log; the
 * statements after it still run.
 */
export function setBlockData(
  location: PlaceExprInput,
  data: string | TextExprInput,
  options: SetBlockDataOptions = {},
): Stmt {
  return withLoc({
    kind: "setBlockData",
    location,
    data: toExpr(data),
    physics: options.physics ?? true,
  });
}
