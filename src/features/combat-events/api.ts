import type {
  Cond,
  EntityExpr,
  EventFilter,
  EventPriority,
  Expr,
  MaybeBlockExpr,
  MaybeEntityExpr,
  NumArg,
  NumExpr,
  Stmt,
  TextExpr,
  TopLevel,
} from "../../ast.js";
import type { EventBody, EventOptions, TypeNameFilter, Value } from "../../builder.js";
import {
  bodyOf,
  eventWithFilter,
  plainEvent,
  requireFilterKeys,
  requirePriority,
  requireTypeNames,
  toExpr,
  toNumExpr,
  withLoc,
} from "../../builder.js";
import { greaterOrEqual } from "../conditions/api.js";
import { eventBlock } from "../event-values/api.js";
import { healthOf } from "../player-state/api.js";

/** Construct a victim expression (the entity that died / was damaged, in death and damage events). */
export function victim(): EntityExpr {
  return { kind: "victim" } as EntityExpr;
}

/** The context of an onDeath handler: no player exists in a death event; the attacker is absent for environmental / command deaths. */
export interface DeathCtx {
  victim(): EntityExpr;
  attacker(): MaybeEntityExpr;
}

/** The context of an onDamage handler: no player exists in a damage event; the attacker is absent for environmental damage. */
export interface DamageCtx {
  victim(): EntityExpr;
  attacker(): MaybeEntityExpr;
  damageAmount(): NumExpr;
  finalDamage(): NumExpr;
  damageIsLethal(): Cond;
  damageCause(): TextExpr;
}

/** The context of an onProjectileHit handler: the shooter is absent for non-entity sources, the victim for a block hit, the block for an entity hit. There is no player value. */
export interface ProjectileHitCtx {
  attacker(): MaybeEntityExpr;
  victim(): MaybeEntityExpr;
  eventBlock(): MaybeBlockExpr;
}

const deathCtx: DeathCtx = {
  victim: () => victim(),
  attacker: () => attacker() as Expr as MaybeEntityExpr,
};

const damageCtx: DamageCtx = {
  victim: () => victim(),
  attacker: () => attacker() as Expr as MaybeEntityExpr,
  damageAmount: () => damageAmount(),
  finalDamage: () => finalDamage(),
  damageIsLethal: () => damageIsLethal(),
  damageCause: () => damageCause(),
};

const projectileHitCtx: ProjectileHitCtx = {
  attacker: () => attacker() as Expr as MaybeEntityExpr,
  victim: () => victim() as Expr as MaybeEntityExpr,
  eventBlock: () => eventBlock() as Expr as MaybeBlockExpr,
};

/** Filter options for onDeath: the victim types of the "of" slot — the death header's only slot (phase 22). */
export interface DeathEventFilter {
  victim?: TypeNameFilter;
  priority?: EventPriority;
}

/**
 * Construct an on-death event: a living entity — ANY living
 * entity, not just a player — dies (phase 22 generalized the
 * v0 player-only form to the original's semantics, probed
 * against the real Skript 2.17.1). Inside, victim() is the
 * entity that died and attacker() is the entity whose damage
 * killed it (the damager of its last damage cause — any
 * entity, not just a killer player; no value for environmental
 * or command deaths). The original has NO player / event-entity
 * value in death events (parse errors there), and its header
 * takes no attacker filter — to react to a kind of killer,
 * filter the victim here and compare typeOf(attacker()) in the
 * body. The optional filter restricts the handler to the named
 * victim types ("on death of zombie").
 */
export function onDeath(body: readonly Stmt[], filter?: DeathEventFilter): TopLevel;

export function onDeath(
  body: (ctx: DeathCtx) => readonly Stmt[],
  filter?: DeathEventFilter,
): TopLevel;

export function onDeath(body: EventBody<DeathCtx>, filter?: DeathEventFilter): TopLevel {
  requireFilterKeys(filter, ["victim", "priority"], "onDeath");
  const f: EventFilter = {};
  if (filter?.victim !== undefined) f.victimTypes = requireTypeNames(filter.victim, "victim");
  return withLoc(
    eventWithFilter(
      "death",
      bodyOf(body, deathCtx),
      f,
      requirePriority(filter?.priority, "onDeath"),
    ),
  );
}

/** Construct an on-damage event: an entity takes damage from any cause. The optional filter restricts it by victim and/or attacker type ("on damage of player by zombie"; either side may be filtered alone). */
export function onDamage(body: readonly Stmt[], filter?: DamageEventFilter): TopLevel;

export function onDamage(
  body: (ctx: DamageCtx) => readonly Stmt[],
  filter?: DamageEventFilter,
): TopLevel;

export function onDamage(body: EventBody<DamageCtx>, filter?: DamageEventFilter): TopLevel {
  requireFilterKeys(filter, ["victim", "attacker", "priority"], "onDamage");
  const f: EventFilter = {};
  if (filter?.victim !== undefined) f.victimTypes = requireTypeNames(filter.victim, "victim");
  if (filter?.attacker !== undefined)
    f.attackerTypes = requireTypeNames(filter.attacker, "attacker");
  return withLoc(
    eventWithFilter(
      "damage",
      bodyOf(body, damageCtx),
      f,
      requirePriority(filter?.priority, "onDamage"),
    ),
  );
}

/** Filter options for onDamage: the victim types of the "of" slot and the attacker types of the "by" slot. */
export interface DamageEventFilter {
  victim?: TypeNameFilter;
  attacker?: TypeNameFilter;
  priority?: EventPriority;
}

/** Construct a projectile-hit event: a projectile hits an entity or a block. attacker() is the shooter (entity shooters only), victim() the hit entity, eventBlock() the hit block. Not cancellable. */
export function onProjectileHit(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onProjectileHit(
  body: (ctx: ProjectileHitCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onProjectileHit(
  body: EventBody<ProjectileHitCtx>,
  options?: EventOptions,
): TopLevel {
  return withLoc(
    plainEvent("projectileHit", bodyOf(body, projectileHitCtx), options, "onProjectileHit"),
  );
}

/** Construct an attacker expression: the entity that caused a damage event (no value for environmental damage). */
export function attacker(): EntityExpr {
  return { kind: "attacker" } as EntityExpr;
}

/** Construct a damage-amount expression: the current damage of the damage event being handled, in hearts, before armor and effects. */
export function damageAmount(): NumExpr {
  return { kind: "damageAmount" } as NumExpr;
}

/** Construct a final-damage expression: what the damage event being handled takes from the victim's health, in hearts, after armor, effects and absorption. After setFinalDamage() it is the amount given there. ENGINE-ONLY. */
export function finalDamage(): NumExpr {
  return { kind: "finalDamage" } as NumExpr;
}

/** Test whether the damage event being handled takes all the health the victim has left. A totem of undying in its hand does not count: it saves the victim afterwards. ENGINE-ONLY (built on finalDamage()). */
export function damageIsLethal(): Cond {
  return greaterOrEqual(finalDamage(), healthOf(victim()));
}

/** Construct a damage-cause expression: the cause of a damage event as a text ("entity attack", "fall", ...). */
export function damageCause(): TextExpr {
  return { kind: "damageCause" } as TextExpr;
}

/** Construct a set-damage statement: rewrite the amount of the damage event being handled, in hearts, before armor and effects. */
export function setDamage(value: Value): Stmt {
  return withLoc({ kind: "setDamage", value: toExpr(value) });
}

/**
 * Construct a set-final-damage statement: the damage event being handled
 * takes exactly this much from the victim's health, in hearts. Armor wears
 * and absorption is used up as without it. It is applied once every handler
 * has run, so a later setDamage() does not change it: give the handler the
 * priority "highest" to see what the others have made of the damage.
 * ENGINE-ONLY.
 */
export function setFinalDamage(hearts: NumArg): Stmt {
  return withLoc({ kind: "setFinalDamage", value: toNumExpr(hearts) });
}
