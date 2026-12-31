import type { NumArg, NumExpr, PlaceExprInput, TextExpr, WorldExprInput } from "../../ast.js";
import { toNumExpr } from "../../builder.js";

// ---------------------------------------------------------------------------
// Reading the terrain, in both modes and without loading a chunk.
// docs/reference/terrain.md has the measured semantics.
// ---------------------------------------------------------------------------

/**
 * The height to stand at in a column: one above its highest block that
 * stops movement or is a liquid. No value while the chunk is not loaded.
 * Without a world it is the server's main world, as with location().
 */
export function surfaceY(x: NumArg, z: NumArg, world?: WorldExprInput): NumExpr {
  const column = { kind: "surfaceY", x: toNumExpr(x), z: toNumExpr(z) };
  return (world === undefined ? column : { ...column, world }) as NumExpr;
}

/** The name of the biome at a place as a text, such as "plains" (`biome at %location%`). */
export function biomeOf(place: PlaceExprInput): TextExpr {
  return { kind: "biomeOf", target: place } as TextExpr;
}
