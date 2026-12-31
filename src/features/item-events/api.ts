import type {
  EntityExpr,
  EntityExprInput,
  EventFilter,
  EventPriority,
  Expr,
  ItemExpr,
  MaybePlayerExpr,
  PlayerExpr,
  Stmt,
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
import { eventEntity, eventItem } from "../event-values/api.js";
import { player } from "../values/api.js";

/** The context of an onPickup handler (the player form). */
export interface PickupCtx {
  player(): PlayerExpr;
  eventItem(): ItemExpr;
}

/** The context of an onDrop handler (the player form). */
export interface DropCtx {
  player(): PlayerExpr;
  eventItem(): ItemExpr;
}

/** The context of an onEntityPickup handler: the picker may be a mob, in which case player has no value. */
export interface EntityPickupCtx {
  eventEntity(): EntityExpr;
  player(): MaybePlayerExpr;
  eventItem(): ItemExpr;
}

/** The context of an onEntityDrop handler. */
export interface EntityDropCtx {
  eventEntity(): EntityExpr;
  droppedItemEntity(): EntityExpr;
  eventItem(): ItemExpr;
}

const pickupCtx: PickupCtx = { player: () => player(), eventItem: () => eventItem() };

const dropCtx: DropCtx = { player: () => player(), eventItem: () => eventItem() };

const entityPickupCtx: EntityPickupCtx = {
  eventEntity: () => eventEntity(),
  player: () => player() as Expr as MaybePlayerExpr,
  eventItem: () => eventItem(),
};

const entityDropCtx: EntityDropCtx = {
  eventEntity: () => eventEntity(),
  droppedItemEntity: () => droppedItemEntity(),
  eventItem: () => eventItem(),
};

/** Filter options for onPickup / onDrop: the item types of the "of" slot. */
export interface ItemEventFilter {
  item?: TypeNameFilter;
  priority?: EventPriority;
}

/** Construct an on-pickup event: a player picks up an item from the ground. The optional filter restricts it to the named item types ("on pick up of wheat"). */
export function onPickup(body: readonly Stmt[], filter?: ItemEventFilter): TopLevel;

export function onPickup(
  body: (ctx: PickupCtx) => readonly Stmt[],
  filter?: ItemEventFilter,
): TopLevel;

export function onPickup(body: EventBody<PickupCtx>, filter?: ItemEventFilter): TopLevel {
  requireFilterKeys(filter, ["item", "priority"], "onPickup");
  const f: EventFilter = {};
  if (filter?.item !== undefined) f.ofTypes = requireTypeNames(filter.item, "item");
  return withLoc(
    eventWithFilter(
      "pickup",
      bodyOf(body, pickupCtx),
      f,
      requirePriority(filter?.priority, "onPickup"),
    ),
  );
}

/** Construct an on-drop event: a player drops an item from their inventory. The optional filter restricts it to the named item types ("on drop of an egg"); cancelling it keeps the item. */
export function onDrop(body: readonly Stmt[], filter?: ItemEventFilter): TopLevel;

export function onDrop(body: (ctx: DropCtx) => readonly Stmt[], filter?: ItemEventFilter): TopLevel;

export function onDrop(body: EventBody<DropCtx>, filter?: ItemEventFilter): TopLevel {
  requireFilterKeys(filter, ["item", "priority"], "onDrop");
  const f: EventFilter = {};
  if (filter?.item !== undefined) f.ofTypes = requireTypeNames(filter.item, "item");
  return withLoc(
    eventWithFilter("drop", bodyOf(body, dropCtx), f, requirePriority(filter?.priority, "onDrop")),
  );
}

// ---------------------------------------------------------------------------
// Core language (phase 22): event generalization — the entity
// pickup / drop forms and the fishing sub-events.
//
// Entity pickup / drop (probed live against the real Skript
// 2.17.1): the explicit entity forms fire for EVERY entity —
// mobs AND players (a player picking up wheat fires both the
// bare and the entity form). Inside, eventEntity() is the
// picker / dropper, eventItem() the stack involved, player()
// is the picker when it is a player and has no value for a
// mob, and droppedItemEntity() (drop only) is the dropped
// Item entity itself, whose stack itemOfEntity() reads. The
// entity drop form does NOT fire for player drops (a player's
// toss is the bare form's event; Bukkit keeps the two in
// separate events, and Skript mirrors that) — a chicken
// laying an egg is the canonical entity drop. A NoAI mob
// never lays / picks up in the original's world either (its
// EggLayTime freezes), which the behavior tests respect.
//
// Fishing: the original (2.10+) has no generic fishing event;
// PlayerFishEvent states map one-to-one onto sub-event
// headers, all probed live (state names are what
// eventFishingState() prints):
//   cast (FISHING)         -> onFishCast          "fishing line cast"
//   approach (LURED)       -> onFishApproach      "lured"
//   bite (BITE)            -> onFishBite          "bite"
//   caught fish (CAUGHT_FISH)   -> onFishCaught   "fish caught"
//   caught entity (CAUGHT_ENTITY) -> onEntityHooked "entity caught"
//   in ground (IN_GROUND)  -> onHookInGround      "bobber in ground"
//   escape (FAILED_ATTEMPT) -> onFishEscape       "fish escape"
//   reel in (REEL_IN)      -> onFishReelIn        "reel in"
// and onFishingStateChange fires for every state. The escape
// state fires when the bite window lapses unreeled (~1s after
// the bite — probed), which is what makes it testable: wait
// for the bite broadcast, then simply do not reel. Inside
// fishing events player() is the fisher, fishingHook() the
// hook entity (type name "fish hook"); in fish-caught events
// eventEntity() / droppedItemEntity() are the caught Item
// entity and itemOfEntity(eventEntity()) is the caught stack
// — fishing events have NO event-item (a parse error in the
// original). In entity-hooked events eventEntity() and
// hookedEntity() are both the caught entity. The fishing
// wait-time / bite-time / approach-angle expressions are NOT
// offered: they read and write timespans, and this subset has
// no timespan value type (the same prerequisite recorded for
// title timings in phase 21).
// ---------------------------------------------------------------------------

/** Construct an entity-pickup event: ANY entity (a mob, or a player too) picks up an item. The optional filter restricts it to the named item types ("on entity pick up of wheat"). */
export function onEntityPickup(body: readonly Stmt[], filter?: ItemEventFilter): TopLevel;

export function onEntityPickup(
  body: (ctx: EntityPickupCtx) => readonly Stmt[],
  filter?: ItemEventFilter,
): TopLevel;

export function onEntityPickup(
  body: EventBody<EntityPickupCtx>,
  filter?: ItemEventFilter,
): TopLevel {
  requireFilterKeys(filter, ["item", "priority"], "onEntityPickup");
  const f: EventFilter = {};
  if (filter?.item !== undefined) f.ofTypes = requireTypeNames(filter.item, "item");
  return withLoc(
    eventWithFilter(
      "entityPickup",
      bodyOf(body, entityPickupCtx),
      f,
      requirePriority(filter?.priority, "onEntityPickup"),
    ),
  );
}

/** Construct an entity-drop event: a NON-player entity drops an item (a chicken laying an egg). Player drops are the bare onDrop form. The optional filter restricts it to the named item types ("on entity drop of egg"). */
export function onEntityDrop(body: readonly Stmt[], filter?: ItemEventFilter): TopLevel;

export function onEntityDrop(
  body: (ctx: EntityDropCtx) => readonly Stmt[],
  filter?: ItemEventFilter,
): TopLevel;

export function onEntityDrop(body: EventBody<EntityDropCtx>, filter?: ItemEventFilter): TopLevel {
  requireFilterKeys(filter, ["item", "priority"], "onEntityDrop");
  const f: EventFilter = {};
  if (filter?.item !== undefined) f.ofTypes = requireTypeNames(filter.item, "item");
  return withLoc(
    eventWithFilter(
      "entityDrop",
      bodyOf(body, entityDropCtx),
      f,
      requirePriority(filter?.priority, "onEntityDrop"),
    ),
  );
}

/** Construct an event-dropped-item expression: the dropped Item entity of an entity drop or a fish catch. */
export function droppedItemEntity(): EntityExpr {
  return { kind: "droppedItemEntity" } as EntityExpr;
}

/** Construct an item-of expression: the item stack an Item entity carries (the caught fish, the dropped item); no value for other entities. */
export function itemOfEntity(target: EntityExprInput): ItemExpr {
  return { kind: "itemOfEntity", target } as ItemExpr;
}
