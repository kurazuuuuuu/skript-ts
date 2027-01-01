import type { BlockExpr, EntityExpr, Expr, Stmt, TopLevel } from "../../ast.js";
import type { EventOptions } from "../../builder.js";
import { plainEvent, withLoc } from "../../builder.js";

// ---------------------------------------------------------------------------
// Changes of the world that no onBlockBreak / onBlockPlace reports as
// such: what a protection has to know about besides digging and
// building. All of them are core language and can be cancelled;
// docs/reference/block-changes.md has the probed details.
// ---------------------------------------------------------------------------

/** Construct a bucket-fill event: a player scoops up a liquid (or powder snow, or what is in a cauldron). eventBlock() is the block it is taken from. */
export function onBucketFill(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("bucketFill", body, options, "onBucketFill"));
}

/** Construct a bucket-empty event: a player pours out a bucket. eventBlock() is where, and typeOf() of it the liquid. */
export function onBucketEmpty(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("bucketEmpty", body, options, "onBucketEmpty"));
}

/** Construct a piston-extend event: eventBlock() is the piston, movedBlocks() what it pushes, each block still where it was. */
export function onPistonExtend(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("pistonExtend", body, options, "onPistonExtend"));
}

/** Construct a piston-retract event: eventBlock() is the piston, movedBlocks() what it pulls, each block still where it was. */
export function onPistonRetract(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("pistonRetract", body, options, "onPistonRetract"));
}

/** Construct an explode event: an entity (TNT, a creeper, ...) explodes. eventEntity() is the entity, eventLocation() where, explodedBlocks() the blocks it destroys. */
export function onExplode(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("explode", body, options, "onExplode"));
}

/** Construct a flow event: water or lava spreads from eventBlock() to futureBlock() (or a dragon egg jumps). It runs for every block of every flow, so keep it short. */
export function onBlockFlow(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("blockFlow", body, options, "onBlockFlow"));
}

/** Construct a block-ignite event: fire is about to start at eventBlock(), lit by a player (player() then has a value), by other fire, lava or lightning. */
export function onBlockIgnite(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("blockIgnite", body, options, "onBlockIgnite"));
}

/** Construct a block-burn event: fire is about to destroy eventBlock(). */
export function onBlockBurn(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("blockBurn", body, options, "onBlockBurn"));
}

/** Construct a pressure-plate event: a player stands on the plate eventBlock(). It keeps running while they do and it is cancelled. */
export function onPressurePlate(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("pressurePlate", body, options, "onPressurePlate"));
}

/** Construct a tripwire event: a player walks into the tripwire eventBlock(). */
export function onTripwire(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("tripwire", body, options, "onTripwire"));
}

/** Construct an entity-change-block event: eventEntity() is about to turn eventBlock() into something else, as when farmland is trampled (player() has a value when a player does it), an enderman takes a block or sand falls and lands. */
export function onEntityChangeBlock(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("entityChangeBlock", body, options, "onEntityChangeBlock"));
}

/** Construct a brew event: the brewing stand eventBlock() finishes its potions, brewingResults(). A cancelled one keeps the ingredient and the bottles. */
export function onBrew(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("brew", body, options, "onBrew"));
}

/** Construct a hanging-break event: an item frame or a painting comes off the wall. hangingEntity() is it, hangingRemover() who or what did it (no value when the block behind it is gone); player() has a value when a player did it. */
export function onHangingBreak(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("hangingBreak", body, options, "onHangingBreak"));
}

/** Construct a moved-blocks list: the blocks a piston event moves, for loopList(). */
export function movedBlocks(): Expr {
  return { kind: "movedBlocks" };
}

/** Construct an exploded-blocks list: the blocks an onExplode event destroys, for loopList(). spareBlock() takes one out. */
export function explodedBlocks(): Expr {
  return { kind: "explodedBlocks" };
}

/** Construct a spare-block statement: the explosion of an onExplode event leaves this block, usually loopValue(), or the blocks of this list standing. */
export function spareBlock(block: Expr): Stmt {
  return withLoc({ kind: "spareBlock", block });
}

/** Construct a brewing-results list: the items an onBrew event makes, for loopList() (always three; an empty bottle slot is air). */
export function brewingResults(): Expr {
  return { kind: "brewingResults" };
}

/** Construct a future-block expression: the block an onBlockFlow event flows into. */
export function futureBlock(): BlockExpr {
  return { kind: "futureBlock" } as BlockExpr;
}

/** Construct a hanging-entity expression: the item frame or painting of an onHangingBreak event. */
export function hangingEntity(): EntityExpr {
  return { kind: "hangingEntity" } as EntityExpr;
}

/** Construct a hanging-remover expression: the player, arrow, TNT, ... that breaks it in an onHangingBreak event; no value when nobody does. */
export function hangingRemover(): EntityExpr {
  return { kind: "hangingRemover" } as EntityExpr;
}
