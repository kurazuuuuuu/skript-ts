import type { EntityExprInput, LocationExprInput, NumArg, NumExpr, Stmt } from "../../ast.js";
import { toNumExpr, withLoc } from "../../builder.js";
import { times } from "../math/api.js";
import { timespan } from "../time/api.js";

// ---------------------------------------------------------------------------
// Steering mobs: where they look and walk, whom they attack, and how
// long they take no damage. Skript 2.17.1 has syntax for all of it, so
// scripts run in both modes; docs/reference/mob-control.md has the
// measured semantics.
// ---------------------------------------------------------------------------

/**
 * Let a mob look at an entity's eyes or a location for five seconds, or
 * turn a player there once (`make ... look at ...`). Nothing happens when
 * the two are in different worlds. Under Skript a mob is removed when its
 * target leaves the world within the five seconds: see the reference.
 */
export function lookAt(entity: EntityExprInput, target: EntityExprInput | LocationExprInput): Stmt {
  return withLoc({ kind: "lookAt", target: entity, at: target });
}

/**
 * Let a mob walk to a location, or to where an entity is now
 * (`make ... pathfind towards ... at speed ...`). The speed is a
 * factor of the mob's own (default 1).
 */
export function moveTo(
  mob: EntityExprInput,
  destination: EntityExprInput | LocationExprInput,
  speed: NumArg = 1,
): Stmt {
  return withLoc({ kind: "moveTo", target: mob, to: destination, speed: toNumExpr(speed) });
}

/** Let a mob go for a living entity (`set target of ...`), or for nobody with null. */
export function setTargetOf(mob: EntityExprInput, victim: EntityExprInput | null): Stmt {
  return withLoc(
    victim === null
      ? { kind: "setTargetOf", target: mob }
      : { kind: "setTargetOf", target: mob, victim },
  );
}

/**
 * Set how many ticks are left of the time in which a living entity
 * is harder to hurt, as after a hit (`set invulnerability time of ...`).
 * Above 10, only damage greater than the last hit counts.
 */
export function setNoDamageTicks(entity: EntityExprInput, ticks: NumArg): Stmt {
  const time =
    typeof ticks === "number" ? timespan(ticks, "ticks") : times(ticks, timespan(1, "ticks"));
  return withLoc({ kind: "setNoDamageTicks", target: entity, time });
}

/** The distance in blocks between two entities or locations; no value when they are in different worlds. */
export function distanceBetween(
  left: EntityExprInput | LocationExprInput,
  right: EntityExprInput | LocationExprInput,
): NumExpr {
  return { kind: "distanceBetween", left, right } as NumExpr;
}
