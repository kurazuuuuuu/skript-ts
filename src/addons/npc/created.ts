import type { SourceLoc } from "../../index.js";

/** An NPC that defineNpc() made in this process, and where. */
export interface CreatedNpc {
  readonly id: string;
  readonly loc?: SourceLoc;
}

/**
 * Every NPC made so far. Nothing else refers to an NPC, so this is the
 * only trace of one whose definitions are in no script. It belongs to the
 * process and not to this module: the scripts of a project may load
 * another copy of skript-ts than the build that looks here.
 */
const key = Symbol.for("skript-ts.createdNpcs");
const shared = globalThis as { [key]?: CreatedNpc[] };

export const createdNpcs: CreatedNpc[] = (shared[key] ??= []);
