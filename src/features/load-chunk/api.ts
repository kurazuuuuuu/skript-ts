import type { PlaceExprInput, Stmt } from "../../ast.js";
import { withLoc } from "../../builder.js";

// ---------------------------------------------------------------------------
// Loading a chunk without stopping the server (ENGINE-ONLY).
// docs/reference/load-chunk.md has the details.
// ---------------------------------------------------------------------------

export interface LoadChunkOptions {
  /** How many chunks around it to load, too, in every direction (0 to 8, default 0). */
  radius?: number;
  /** How long the chunks stay loaded at least, in seconds (more than 0, at most 3600, default 10). */
  keepSeconds?: number;
}

const MAX_RADIUS = 8;
const DEFAULT_KEEP_SECONDS = 10;
const MAX_KEEP_SECONDS = 3600;

/**
 * Construct a load-chunk statement (engine-only): load the chunk of a place
 * in the background, generating it when it is new. The rest of the trigger
 * waits for it, as with wait(), while the server runs on.
 */
export function loadChunk(location: PlaceExprInput, options: LoadChunkOptions = {}): Stmt {
  const radius = options.radius ?? 0;
  if (!Number.isInteger(radius) || radius < 0 || radius > MAX_RADIUS) {
    throw new RangeError(
      `loadChunk radius must be a whole number from 0 to ${MAX_RADIUS}, got ${radius}`,
    );
  }
  const keepSeconds = options.keepSeconds ?? DEFAULT_KEEP_SECONDS;
  if (!(keepSeconds > 0 && keepSeconds <= MAX_KEEP_SECONDS)) {
    throw new RangeError(
      `loadChunk keepSeconds must be above 0 and at most ${MAX_KEEP_SECONDS}, got ${keepSeconds}`,
    );
  }
  return withLoc({ kind: "loadChunk", location, radius, keepSeconds });
}
