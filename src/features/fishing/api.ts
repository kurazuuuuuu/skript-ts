import type {
  EntityExpr,
  Expr,
  NumArg,
  NumExpr,
  PlayerExpr,
  Stmt,
  TextExpr,
  TimespanExpr,
  TimespanExprInput,
  TopLevel,
} from "../../ast.js";
import type { EventBody, EventOptions } from "../../builder.js";
import { bodyOf, plainEvent, toNumExpr, withLoc } from "../../builder.js";
import { eventEntity } from "../event-values/api.js";
import type { FishingStateName } from "./ast.js";
import { droppedItemEntity } from "../item-events/api.js";
import { player } from "../values/api.js";

export type { FishingStateName } from "./ast.js";

/** The context shared by the fishing sub-events: the fisher, the hook, the state and the hook's timing / angle readings. Fishing events have no event-item. */
export interface FishingCtx {
  player(): PlayerExpr;
  fishingHook(): EntityExpr;
  eventFishingState(): TextExpr;
  fishingWaitTime(bound: "min" | "max"): TimespanExpr;
  fishingBiteTime(): TimespanExpr;
  fishingApproachAngle(bound: "min" | "max"): NumExpr;
}

/** The context of an onFishCaught handler: the caught thing is an Item entity. */
export interface FishCaughtCtx extends FishingCtx {
  eventEntity(): EntityExpr;
  droppedItemEntity(): EntityExpr;
}

/** The context of an onEntityHooked handler. */
export interface EntityHookedCtx extends FishingCtx {
  eventEntity(): EntityExpr;
  hookedEntity(): EntityExpr;
}

const fishingCtx: FishingCtx = {
  player: () => player(),
  fishingHook: () => fishingHook(),
  eventFishingState: () => eventFishingState(),
  fishingWaitTime: (bound) => fishingWaitTime(bound),
  fishingBiteTime: () => fishingBiteTime(),
  fishingApproachAngle: (bound) => fishingApproachAngle(bound),
};

const fishCaughtCtx: FishCaughtCtx = {
  ...fishingCtx,
  eventEntity: () => eventEntity(),
  droppedItemEntity: () => droppedItemEntity(),
};

const entityHookedCtx: EntityHookedCtx = {
  ...fishingCtx,
  eventEntity: () => eventEntity(),
  hookedEntity: () => hookedEntity(),
};

/** Construct a fish-cast event: a player casts a fishing line (state "fishing line cast"). */
export function onFishCast(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onFishCast(
  body: (ctx: FishingCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onFishCast(body: EventBody<FishingCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("fishCast", bodyOf(body, fishingCtx), options, "onFishCast"));
}

/** Construct a fish-approach event: a fish is approaching the bobber (state "lured"). */
export function onFishApproach(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onFishApproach(
  body: (ctx: FishingCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onFishApproach(body: EventBody<FishingCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("fishApproach", bodyOf(body, fishingCtx), options, "onFishApproach"));
}

/** Construct a fish-bite event: a fish bites the hook (state "bite"). Reel in promptly or the fish escapes. */
export function onFishBite(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onFishBite(
  body: (ctx: FishingCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onFishBite(body: EventBody<FishingCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("fishBite", bodyOf(body, fishingCtx), options, "onFishBite"));
}

/** Construct a fish-caught event: the player reels in a fish (state "fish caught"). The caught stack is itemOfEntity(eventEntity()). */
export function onFishCaught(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onFishCaught(
  body: (ctx: FishCaughtCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onFishCaught(body: EventBody<FishCaughtCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("fishCaught", bodyOf(body, fishCaughtCtx), options, "onFishCaught"));
}

/** Construct an entity-hooked event: the hook catches an entity (state "entity caught"). hookedEntity() / eventEntity() are the caught entity. */
export function onEntityHooked(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onEntityHooked(
  body: (ctx: EntityHookedCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onEntityHooked(body: EventBody<EntityHookedCtx>, options?: EventOptions): TopLevel {
  return withLoc(
    plainEvent("entityHooked", bodyOf(body, entityHookedCtx), options, "onEntityHooked"),
  );
}

/** Construct a hook-in-ground event: the bobber hits the ground (state "bobber in ground"). */
export function onHookInGround(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onHookInGround(
  body: (ctx: FishingCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onHookInGround(body: EventBody<FishingCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("hookInGround", bodyOf(body, fishingCtx), options, "onHookInGround"));
}

/** Construct a fish-escape event: the bite window lapsed without a reel-in and the fish got away (state "fish escape"). */
export function onFishEscape(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onFishEscape(
  body: (ctx: FishingCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onFishEscape(body: EventBody<FishingCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("fishEscape", bodyOf(body, fishingCtx), options, "onFishEscape"));
}

/** Construct a fish-reel-in event: the player reels the line in without a catch (state "reel in"). */
export function onFishReelIn(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onFishReelIn(
  body: (ctx: FishingCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onFishReelIn(body: EventBody<FishingCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("fishReelIn", bodyOf(body, fishingCtx), options, "onFishReelIn"));
}

/** Construct a fishing-state-change event: fires for EVERY fishing state; read the state with eventFishingState(). */
export function onFishingStateChange(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onFishingStateChange(
  body: (ctx: FishingCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onFishingStateChange(
  body: EventBody<FishingCtx>,
  options?: EventOptions,
): TopLevel {
  return withLoc(
    plainEvent("fishingStateChange", bodyOf(body, fishingCtx), options, "onFishingStateChange"),
  );
}

/** Construct a hooked-entity expression: the entity a fishing hook caught (entity-hooked events). */
export function hookedEntity(): EntityExpr {
  return { kind: "hookedEntity" } as EntityExpr;
}

/** Construct a fishing-hook expression: the hook (bobber) entity of a fishing event; its type name is "fish hook". */
export function fishingHook(): EntityExpr {
  return { kind: "fishingHook" } as EntityExpr;
}

/** Construct an event-fishing-state expression: the state of a fishing event as its name text ("bite", "fish caught", ...). */
export function eventFishingState(): TextExpr {
  return { kind: "eventFishingState" } as TextExpr;
}

const FISHING_STATE_NAMES: readonly FishingStateName[] = [
  "fishing line cast",
  "lured",
  "bite",
  "fish caught",
  "entity caught",
  "bobber in ground",
  "fish escape",
  "reel in",
];

/** Construct a fishing-state literal: the value eventFishingState() compares against, written bare in the .sk text like a weather or game mode literal. */
export function fishingState(name: FishingStateName): Expr {
  if (!FISHING_STATE_NAMES.includes(name)) {
    throw new RangeError(`unknown fishing state "${name}"`);
  }
  return { kind: "fishingState", name };
}

/** Validates a fishing bound argument ("min" or "max"). */
function requireFishingBound(bound: "min" | "max"): "min" | "max" {
  if (bound !== "min" && bound !== "max") {
    throw new RangeError(`invalid fishing bound: ${String(bound)}`);
  }
  return bound;
}

/** The current fishing hook's wait-time bound (phase 23): an event value of fishing events, defaulting to a 5-30 second roll before a lure. */
export function fishingWaitTime(bound: "min" | "max"): TimespanExpr {
  return { kind: "fishingWaitTime", bound: requireFishingBound(bound) } as TimespanExpr;
}

/** The current fishing hook's bite time (phase 23): an event value of fishing events, 0 seconds until a fish starts approaching. */
export function fishingBiteTime(): TimespanExpr {
  return { kind: "fishingBiteTime" } as TimespanExpr;
}

/** The current fishing hook's approach-angle bound (phase 23): an event value of fishing events, defaulting to 0 and 360 degrees before a lure. */
export function fishingApproachAngle(bound: "min" | "max"): NumExpr {
  return { kind: "fishingApproachAngle", bound: requireFishingBound(bound) } as NumExpr;
}

/** Sets the current fishing hook's wait-time bound (phase 23). */
export function setFishingWaitTime(bound: "min" | "max", value: TimespanExprInput): Stmt {
  return withLoc({ kind: "setFishingWaitTime", bound: requireFishingBound(bound), value });
}

/** Sets the current fishing hook's bite time (phase 23). */
export function setFishingBiteTime(value: TimespanExprInput): Stmt {
  return withLoc({ kind: "setFishingBiteTime", value });
}

/** Sets the current fishing hook's approach-angle bound (phase 23). */
export function setFishingApproachAngle(bound: "min" | "max", value: NumArg): Stmt {
  return withLoc({
    kind: "setFishingApproachAngle",
    bound: requireFishingBound(bound),
    value: toNumExpr(value),
  });
}
