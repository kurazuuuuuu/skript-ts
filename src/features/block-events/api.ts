import type {
  BlockExpr,
  ClickHand,
  EntityExpr,
  EventFilter,
  EventPriority,
  Expr,
  ItemExpr,
  MaybeBlockExpr,
  MaybeEntityExpr,
  MaybeItemExpr,
  PlayerExpr,
  Stmt,
  TextExpr,
  TopLevel,
} from "../../ast.js";
import type { EventBody, TypeNameFilter } from "../../builder.js";
import {
  bodyOf,
  eventWithFilter,
  requireFilterKeys,
  requirePriority,
  requireTypeNames,
  withLoc,
} from "../../builder.js";
import { eventBlock, eventItem } from "../event-values/api.js";
import { player } from "../values/api.js";

/**
 * The context of an onBlockBreak handler: eventItem is the broken block in item form, not the tool in hand.
 * Buckets, item frames, paintings and the knots of leads come here as well: eventBlock(), eventItem() or
 * player() may have no value then (docs/reference/block-changes.md).
 */
export interface BlockBreakCtx {
  player(): PlayerExpr;
  eventBlock(): BlockExpr;
  eventItem(): ItemExpr;
}

/**
 * The context of an onBlockPlace handler.
 * Buckets, item frames, paintings and the knots of leads come here as well: eventBlock(), eventItem() or
 * player() may have no value then (docs/reference/block-changes.md).
 */
export interface BlockPlaceCtx {
  player(): PlayerExpr;
  eventBlock(): BlockExpr;
  eventItem(): ItemExpr;
}

/** The context of an onRightClick handler: the block is absent for air / entity clicks, the item for an empty hand, the clicked entity for block / air clicks. */
export interface RightClickCtx {
  player(): PlayerExpr;
  eventBlock(): MaybeBlockExpr;
  eventItem(): MaybeItemExpr;
  clickedEntity(): MaybeEntityExpr;
  clickedHand(): TextExpr;
}

/** The context of an onLeftClick handler: like the right click, but with no clicked entity (clicking an entity is the damage event). */
export interface LeftClickCtx {
  player(): PlayerExpr;
  eventBlock(): MaybeBlockExpr;
  eventItem(): MaybeItemExpr;
}

const blockBreakCtx: BlockBreakCtx = {
  player: () => player(),
  eventBlock: () => eventBlock(),
  eventItem: () => eventItem(),
};

const blockPlaceCtx: BlockPlaceCtx = {
  player: () => player(),
  eventBlock: () => eventBlock(),
  eventItem: () => eventItem(),
};

const rightClickCtx: RightClickCtx = {
  player: () => player(),
  eventBlock: () => eventBlock() as Expr as MaybeBlockExpr,
  eventItem: () => eventItem() as Expr as MaybeItemExpr,
  clickedEntity: () => clickedEntity() as Expr as MaybeEntityExpr,
  clickedHand: () => clickedHand(),
};

const leftClickCtx: LeftClickCtx = {
  player: () => player(),
  eventBlock: () => eventBlock() as Expr as MaybeBlockExpr,
  eventItem: () => eventItem() as Expr as MaybeItemExpr,
};

// ---------------------------------------------------------------------------
// Core language (phase 14): gameplay events — block break / place,
// right / left click, damage
//
// Semantics mirror the real Skript 2.17.1, verified against the
// sandbox server with hand-written probe scripts and mineflayer
// behavior tests (see the development log):
//
// - Each event starts as the unfiltered form ("on block break",
//   "on damage"); Skript's filtered forms ("on break of stone",
//   "on damage of player by zombie") arrived in phase 16 — see
//   the filter options on the builders below.
// - eventBlock() is the block the event is about; a click into
//   air has no block. eventItem() is the item in the player's
//   hand for click events and the item being placed for place
//   events; in break events it is the broken block in item form
//   (NOT the tool in hand — verified live: digging grass with a
//   sword in hand reported "grass block"). In damage events
//   victim() is the entity
//   taking damage and attacker() the entity that caused it —
//   attacker() has no value for environmental damage (fall,
//   lava, ...). damageAmount() is the event's current amount:
//   it reflects setDamage() writes made earlier in the handler.
//   damageCause() is the cause as a text ("entity attack").
// - The bare player()/eventPlayer() are NOT defined in damage
//   events — Skript rejects them at parse time ("There's no
//   player in an on damage event"), and the engine mirrors that
//   by leaving both unset there. Use victim()/attacker().
// - cancelEvent() prevents the action the event describes (the
//   block stays, the damage is not applied); uncancelEvent()
//   undoes a cancellation made earlier in the same event.
// - Cancellation state and handler priority (probed against
//   the real Skript 2.17.1, 2026-11-13): a builder's `priority`
//   option emits Skript's `with priority <level>` header suffix
//   (after any filter slots). Handlers for one event run from
//   the lowest slot to monitor; handlers in the same slot run
//   in declaration order. Probed subtlety (r7): a handler with
//   NO priority declared dispatches in the HIGH slot, not the
//   normal one — only an explicit "normal" lands in the normal
//   slot — and the engine's dispatch mirrors that exactly.
//   Once the event is cancelled, NO later slot runs at all
//   (monitor included), while the handlers of the same slot
//   still do. That is what makes a late-priority guard pattern
//   work — put the XP/reward handler at a late priority and a
//   protection handler (or plugin) cancelling in an earlier
//   slot keeps it from ever running. eventCancelled() reads
//   the live state inside a handler (true after its own
//   cancelEvent(), false again after uncancelEvent()).
// - typeOf() yields a value's Skript type name; comparing it
//   against item("...") literals is the supported way to test
//   what a block or item is. A missing value has no type.
// ---------------------------------------------------------------------------

/**
 * Construct an on-block-break event: a player breaks a block. The optional filter restricts it to the named block types ("on break of stone").
 * Buckets, item frames, paintings and the knots of leads come here as well: eventBlock(), eventItem() or
 * player() may have no value then (docs/reference/block-changes.md).
 */
export function onBlockBreak(body: readonly Stmt[], filter?: BlockEventFilter): TopLevel;

export function onBlockBreak(
  body: (ctx: BlockBreakCtx) => readonly Stmt[],
  filter?: BlockEventFilter,
): TopLevel;

export function onBlockBreak(body: EventBody<BlockBreakCtx>, filter?: BlockEventFilter): TopLevel {
  return withLoc(
    eventWithFilter(
      "blockBreak",
      bodyOf(body, blockBreakCtx),
      blockFilter(filter, "onBlockBreak"),
      requirePriority(filter?.priority, "onBlockBreak"),
    ),
  );
}

/**
 * Construct an on-block-place event: a player places a block. The optional filter restricts it to the named block types ("on place of stone").
 * Buckets, item frames, paintings and the knots of leads come here as well: eventBlock(), eventItem() or
 * player() may have no value then (docs/reference/block-changes.md).
 */
export function onBlockPlace(body: readonly Stmt[], filter?: BlockEventFilter): TopLevel;

export function onBlockPlace(
  body: (ctx: BlockPlaceCtx) => readonly Stmt[],
  filter?: BlockEventFilter,
): TopLevel;

export function onBlockPlace(body: EventBody<BlockPlaceCtx>, filter?: BlockEventFilter): TopLevel {
  return withLoc(
    eventWithFilter(
      "blockPlace",
      bodyOf(body, blockPlaceCtx),
      blockFilter(filter, "onBlockPlace"),
      requirePriority(filter?.priority, "onBlockPlace"),
    ),
  );
}

/** Construct an on-right-click event: a player right-clicks a block, an entity, or air. The optional filter restricts it by clicked block, clicked entity and/or held item ("on right click on a villager with a stick"). A click runs its handlers once, with the hand that comes first, and cancelling it stops both hands; see {@link RightClickEventFilter} to pick the hand. */
export function onRightClick(body: readonly Stmt[], filter?: RightClickEventFilter): TopLevel;

export function onRightClick(
  body: (ctx: RightClickCtx) => readonly Stmt[],
  filter?: RightClickEventFilter,
): TopLevel;

export function onRightClick(
  body: EventBody<RightClickCtx>,
  filter?: RightClickEventFilter,
): TopLevel {
  const { hand, ...rest } = filter ?? {};
  if (hand !== undefined && !CLICK_HANDS.includes(hand)) {
    throw new RangeError(
      `onRightClick: unknown hand "${String(hand)}" (expected one of ${CLICK_HANDS.join(", ")})`,
    );
  }
  const slots = clickFilter(rest, "onRightClick");
  return withLoc(
    eventWithFilter(
      "rightClick",
      bodyOf(body, rightClickCtx),
      hand === undefined ? slots : { ...slots, hand },
      requirePriority(filter?.priority, "onRightClick"),
    ),
  );
}

/** Construct an on-left-click event: a player left-clicks a block or air (attacking an entity is the damage event, not a click). The optional filter restricts it like onRightClick's. */
export function onLeftClick(body: readonly Stmt[], filter?: ClickEventFilter): TopLevel;

export function onLeftClick(
  body: (ctx: LeftClickCtx) => readonly Stmt[],
  filter?: ClickEventFilter,
): TopLevel;

export function onLeftClick(body: EventBody<LeftClickCtx>, filter?: ClickEventFilter): TopLevel {
  return withLoc(
    eventWithFilter(
      "leftClick",
      bodyOf(body, leftClickCtx),
      clickFilter(filter, "onLeftClick"),
      requirePriority(filter?.priority, "onLeftClick"),
    ),
  );
}

/** Filter options for onBlockBreak / onBlockPlace: the block types of the "of" slot. */
export interface BlockEventFilter {
  block?: TypeNameFilter;
  priority?: EventPriority;
}

/** Filter options for onRightClick / onLeftClick: the clicked block types ("on"), the clicked entity types ("on") and the held item types ("with"). Block and entity are mutually exclusive — a click has either a block or an entity target. */
export interface ClickEventFilter {
  block?: TypeNameFilter;
  entity?: TypeNameFilter;
  item?: TypeNameFilter;
  priority?: EventPriority;
}

/** Filter options for onRightClick: those of a click, and the hand. */
export interface RightClickEventFilter extends ClickEventFilter {
  /** Run for the main hand, for the off hand, or once for each hand that clicks. ENGINE-ONLY: scripts using it deploy IR-only. Without it a click runs the handler once, with whichever hand comes first. */
  hand?: ClickHand;
}

const CLICK_HANDS: readonly ClickHand[] = ["main", "off", "any"];

function blockFilter(filter: BlockEventFilter | undefined, what: string): EventFilter {
  requireFilterKeys(filter, ["block", "priority"], what);
  const f: EventFilter = {};
  if (filter?.block !== undefined) f.ofTypes = requireTypeNames(filter.block, "block");
  return f;
}

function clickFilter(filter: ClickEventFilter | undefined, what: string): EventFilter {
  requireFilterKeys(filter, ["block", "entity", "item", "priority"], what);
  if (filter?.block !== undefined && filter?.entity !== undefined) {
    throw new RangeError(`${what}: a click filter cannot name both a block and an entity target`);
  }
  const f: EventFilter = {};
  if (filter?.block !== undefined) f.onTypes = requireTypeNames(filter.block, "block");
  if (filter?.entity !== undefined) f.onEntityTypes = requireTypeNames(filter.entity, "entity");
  if (filter?.item !== undefined) f.withTypes = requireTypeNames(filter.item, "item");
  return f;
}

/** Construct a clicked-entity expression: the entity a right click interacted with (no value for block or air clicks). */
export function clickedEntity(): EntityExpr {
  return { kind: "clickedEntity" } as EntityExpr;
}

/** Construct a clicked-hand expression: the hand a click event is about, as the text "main" or "off". Left clicks are always "main"; no value outside click events. ENGINE-ONLY. */
export function clickedHand(): TextExpr {
  return { kind: "clickedHand" } as TextExpr;
}
