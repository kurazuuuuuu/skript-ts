import type {
  BlockChangeCause,
  EventPriority,
  MaybeBlockExpr,
  Stmt,
  TextExpr,
  TopLevel,
} from "../../ast.js";
import type { EventOptions } from "../../builder.js";
import { plainEvent, requireFilterKeys, withLoc } from "../../builder.js";

const CAUSES: readonly BlockChangeCause[] = [
  "break",
  "place",
  "bucket",
  "trample",
  "piston",
  "explosion",
  "flow",
  "fire",
  "dispenser",
  "growth",
  "entity",
];

/** Options of onBlockChange. */
export interface BlockChangeOptions {
  /** Run for these causes only. Left out: for all of them. */
  cause?: BlockChangeCause | readonly BlockChangeCause[];
  priority?: EventPriority;
}

/**
 * Construct a block-change event: anything is about to change the block eventBlock(), whoever or whatever it is.
 * It runs once for each block, and cancelEvent() saves that block: an explosion or a tree goes on without it,
 * everything else (a piston, a bucket, ...) stops as a whole. changeCause() says why, changeSource() from which
 * block, player() by whom and eventEntity() by what, where there is one. ENGINE-ONLY: scripts using it deploy
 * IR-only; onBlockBreak, onBucketFill, onExplode and so on are the core events.
 */
export function onBlockChange(body: readonly Stmt[], options?: BlockChangeOptions): TopLevel {
  requireFilterKeys(options, ["cause", "priority"], "onBlockChange");
  const top = plainEvent("blockChange", body, { priority: options?.priority }, "onBlockChange");
  if (options?.cause === undefined) return withLoc(top);
  const causes = typeof options.cause === "string" ? [options.cause] : [...options.cause];
  if (causes.length === 0)
    throw new RangeError("onBlockChange: cause must name at least one cause");
  for (const cause of causes) {
    if (!CAUSES.includes(cause)) {
      throw new RangeError(
        `onBlockChange: unknown cause "${String(cause)}" (expected one of ${CAUSES.join(", ")})`,
      );
    }
  }
  return withLoc({ ...top, filter: { causes } } as TopLevel);
}

/** Construct a change-cause expression: why the block of an onBlockChange event changes, one of the BlockChangeCause texts. ENGINE-ONLY. */
export function changeCause(): TextExpr {
  return { kind: "changeCause" } as TextExpr;
}

/** Construct a change-source expression: the block that an onBlockChange event comes from, i.e. the piston, the liquid, the fire, the exploding bed, the dispenser or the block something grows from; no value when there is none. ENGINE-ONLY. */
export function changeSource(): MaybeBlockExpr {
  return { kind: "changeSource" } as MaybeBlockExpr;
}

/** Construct a crafter-craft event: the crafter eventBlock() is about to make eventItem(). Cancelling it keeps the ingredients in the crafter. ENGINE-ONLY. */
export function onCrafterCraft(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("crafterCraft", body, options, "onCrafterCraft"));
}

/** Construct a campfire-cook event: the campfire eventBlock() has finished cooking eventItem(). Cancelling it leaves the raw food on the fire. ENGINE-ONLY. */
export function onCampfireCook(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("campfireCook", body, options, "onCampfireCook"));
}
