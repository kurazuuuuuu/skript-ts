import type { NumArg, NumExpr, PlaceExprInput, TextExpr, WorldExprInput } from "../../ast.js";
import { toNumExpr } from "../../builder.js";

// ---------------------------------------------------------------------------
// Reading the terrain, in both modes and without loading a chunk.
// docs/reference/terrain.md has the measured semantics.
// ---------------------------------------------------------------------------

/** Options for surfaceY(): which world, and whether leaves count as ground. */
export interface SurfaceYOptions {
  /** The world to read; without one it is the server's main world. */
  world?: WorldExprInput;
  /**
   * Read the height as if leaves were air (ENGINE-ONLY: Skript 2.17.1 has
   * no expression for it — probed — so a script using it has no `.sk` form).
   * The default (false) is portable and identical in both modes.
   */
  ignoreLeaves?: boolean;
}

/**
 * The height to stand at in a column: one above its highest block that
 * stops movement or is a liquid. No value while the chunk is not loaded.
 * Without a world it is the server's main world, as with location().
 * With `{ ignoreLeaves: true }` leaves do not count, which is engine-only.
 */
export function surfaceY(x: NumArg, z: NumArg, world?: WorldExprInput): NumExpr;
export function surfaceY(x: NumArg, z: NumArg, options: SurfaceYOptions): NumExpr;
export function surfaceY(
  x: NumArg,
  z: NumArg,
  worldOrOptions?: WorldExprInput | SurfaceYOptions,
): NumExpr {
  const column = { x: toNumExpr(x), z: toNumExpr(z) };
  if (worldOrOptions !== undefined && !("kind" in worldOrOptions)) {
    const options = worldOrOptions;
    const withWorld = (kind: string) =>
      (options.world === undefined
        ? { kind, ...column }
        : { kind, ...column, world: options.world }) as NumExpr;
    return options.ignoreLeaves === true ? withWorld("surfaceYNoLeaves") : withWorld("surfaceY");
  }
  return (
    worldOrOptions === undefined
      ? { kind: "surfaceY", ...column }
      : { kind: "surfaceY", ...column, world: worldOrOptions }
  ) as NumExpr;
}

/** The name of the biome at a place as a text, such as "plains" (`biome at %location%`). */
export function biomeOf(place: PlaceExprInput): TextExpr {
  return { kind: "biomeOf", target: place } as TextExpr;
}
