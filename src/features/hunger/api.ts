import type {
  Cond,
  EventPriority,
  Expr,
  ItemExprInput,
  MaybeItemExpr,
  NumArg,
  NumExpr,
  PlayerExpr,
  PlayerExprInput,
  Stmt,
  TextExpr,
  TopLevel,
} from "../../ast.js";
import type { EventBody, EventOptions } from "../../builder.js";
import {
  bodyOf,
  eventWithFilter,
  plainEvent,
  requireFilterKeys,
  requirePriority,
  toNumExpr,
  withLoc,
} from "../../builder.js";
import { eventItem } from "../event-values/api.js";
import { player } from "../values/api.js";

/** The context of an onRegain handler: who gets health back, how much (in hearts) and why. */
export interface RegainCtx {
  player(): PlayerExpr;
  regainAmount(): NumExpr;
  regainReason(): TextExpr;
}

/** The context of an onFoodChange handler: the change in drumsticks, whether it comes from eating, and the food it comes from, if any. */
export interface FoodChangeCtx {
  player(): PlayerExpr;
  foodChange(): NumExpr;
  eatingFood(): Cond;
  eventItem(): MaybeItemExpr;
}

/** The context of an onExhaust handler. */
export interface ExhaustCtx {
  player(): PlayerExpr;
}

const regainCtx: RegainCtx = {
  player: () => player(),
  regainAmount: () => regainAmount(),
  regainReason: () => regainReason(),
};

const foodChangeCtx: FoodChangeCtx = {
  player: () => player(),
  foodChange: () => foodChange(),
  eatingFood: () => eatingFood(),
  eventItem: () => eventItem() as Expr as MaybeItemExpr,
};

const exhaustCtx: ExhaustCtx = { player: () => player() };

const EXHAUSTION_REASONS = [
  "attack",
  "block mined",
  "crouch",
  "damaged",
  "enchantment effect",
  "hunger effect",
  "jump",
  "jump sprint",
  "regen",
  "sprint",
  "swim",
  "unknown",
  "walk",
  "walk on water",
  "walk underwater",
] as const;

/** What makes a player hungry. */
export type ExhaustionReason = (typeof EXHAUSTION_REASONS)[number];

/** Filter options for onExhaust: the reason, or several of them. */
export interface ExhaustEventFilter {
  reason?: ExhaustionReason | readonly ExhaustionReason[];
  priority?: EventPriority;
}

/** Construct a regain event: a player is about to get health back. Cancelling keeps their health as it is. ENGINE-ONLY. */
export function onRegain(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onRegain(
  body: (ctx: RegainCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onRegain(body: EventBody<RegainCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("regain", bodyOf(body, regainCtx), options, "onRegain"));
}

/** Construct a regain-amount expression: how much health the player gets back in onRegain, in hearts. ENGINE-ONLY. */
export function regainAmount(): NumExpr {
  return { kind: "regainAmount" } as NumExpr;
}

/** Construct a regain-reason expression: why the player gets health back in onRegain, as a text: "satiated" (from being full), "regen" (on peaceful), "magic" (a potion of healing), "magic regen" (regeneration), ... ENGINE-ONLY. */
export function regainReason(): TextExpr {
  return { kind: "regainReason" } as TextExpr;
}

/** Construct a set-regain-amount statement: the player gets this much health back in onRegain, in hearts. ENGINE-ONLY. */
export function setRegainAmount(hearts: NumArg): Stmt {
  return withLoc({ kind: "setRegainAmount", value: toNumExpr(hearts) });
}

/** Construct a food-change event: a player's food level is about to go up or down. eventItem() is the food, if they eat an item. Cancelling keeps the food level and the saturation. ENGINE-ONLY. */
export function onFoodChange(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onFoodChange(
  body: (ctx: FoodChangeCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onFoodChange(body: EventBody<FoodChangeCtx>, options?: EventOptions): TopLevel {
  return withLoc(plainEvent("foodChange", bodyOf(body, foodChangeCtx), options, "onFoodChange"));
}

/** Construct a food-change expression: by how much the food level changes in onFoodChange, in drumsticks; negative when it goes down. What does not fit into ten is not in it. ENGINE-ONLY. */
export function foodChange(): NumExpr {
  return { kind: "foodChange" } as NumExpr;
}

/** Test whether an onFoodChange change comes from eating (an item in hand, or a cake). ENGINE-ONLY. */
export function eatingFood(): Cond {
  return { kind: "eatingFood" } as Cond;
}

/** Construct an exhaust event: something a player does makes them hungry. Cancelling it does not count. Walking and sprinting fire it all the time: name the reasons you need. ENGINE-ONLY. */
export function onExhaust(body: readonly Stmt[], filter?: ExhaustEventFilter): TopLevel;

export function onExhaust(
  body: (ctx: ExhaustCtx) => readonly Stmt[],
  filter?: ExhaustEventFilter,
): TopLevel;

export function onExhaust(body: EventBody<ExhaustCtx>, filter?: ExhaustEventFilter): TopLevel {
  requireFilterKeys(filter, ["reason", "priority"], "onExhaust");
  const given = filter?.reason;
  const reasons = given === undefined ? undefined : [given].flat();
  if (reasons?.length === 0) throw new RangeError("onExhaust: name at least one reason");
  for (const reason of reasons ?? []) {
    if (!EXHAUSTION_REASONS.includes(reason)) {
      throw new RangeError(
        `onExhaust: unknown reason "${String(reason)}" (expected one of ${EXHAUSTION_REASONS.join(", ")})`,
      );
    }
  }
  return withLoc(
    eventWithFilter(
      "exhaust",
      bodyOf(body, exhaustCtx),
      reasons === undefined ? {} : { reasons },
      requirePriority(filter?.priority, "onExhaust"),
    ),
  );
}

/** Construct an exhaustion-of expression: how much a player has exerted themselves since they last lost saturation or food, which happens at 4. ENGINE-ONLY. */
export function exhaustionOf(target: PlayerExprInput): NumExpr {
  return { kind: "exhaustionOf", target } as NumExpr;
}

/** Construct a set-exhaustion statement: 0 to 40. ENGINE-ONLY. */
export function setExhaustion(target: PlayerExprInput, value: NumArg): Stmt {
  return withLoc({ kind: "setExhaustion", target, value: toNumExpr(value) });
}

/** Construct a nutrition-of expression: how much an item fills, in drumsticks; no value for what is not food. ENGINE-ONLY. */
export function nutritionOf(target: ItemExprInput): NumExpr {
  return { kind: "nutritionOf", target } as NumExpr;
}
