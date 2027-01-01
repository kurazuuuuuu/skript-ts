import type {
  Cond,
  EntityExprInput,
  Expr,
  NumArg,
  NumExpr,
  PlayerExprInput,
  Stmt,
} from "../../ast.js";
import { toNumExpr, withLoc } from "../../builder.js";
import type { GameModeName } from "./ast.js";

export type { GameModeName } from "./ast.js";

// ---------------------------------------------------------------------------
// Core language (phase 19): player / entity state and effects
//
// Semantics mirror the real Skript 2.17.1, verified against the
// sandbox server with hand-written probe scripts (five rounds,
// NBT ground truth read back through the server console; see the
// development log):
//
// - Units: health and max health are in HEARTS (half the Bukkit
//   hit points), food level in drumsticks (half the food points),
//   saturation unscaled. Setting health clamps to the maximum
//   (0 kills); setting food rounds to whole points (6.3
//   drumsticks lands on 13 points); setting max health rewrites
//   the attribute base and leaves current health alone;
//   saturation is not clamped to the food level. `heal` refills,
//   `heal by n` heals n hearts.
// - Game mode: reading yields the bare name text; comparing and
//   setting need the bare literal (gameModeType) — a quoted text
//   never compares (it is a parse error in conditions) and a set
//   from a text variable silently does nothing, exactly the
//   phase-18 weather situation.
// - Experience is the TOTAL points (level + progress share);
//   setting it re-derives level and progress, adding adds
//   points. Setting the level preserves the progress fraction.
// - Potions: apply takes a type name, an optional level
//   (default 1) and an optional duration in seconds (default 30
//   seconds in the original — a durationless apply leaves a
//   600-tick effect). Every vanilla type name was probed,
//   including "swiftness" as an alias of speed. Remove takes one
//   type; the original has no remove-all form.
// - Spawn / drop are the plain effects: spawn
//   [<n> of] <type> at a location or entity (the spawned entity
//   is readable as lastSpawnedEntity), and drop an item expression
//   at a location. Sounds are in audio-api.ts.
// ---------------------------------------------------------------------------

/** Construct a health expression: the living entity's health in hearts (`health of %entity%`; 10 is full for a player). */
export function healthOf(target: EntityExprInput): NumExpr {
  return { kind: "healthOf", target } as NumExpr;
}

/** Construct a max-health expression: the living entity's maximum health in hearts (`max health of %entity%`). */
export function maxHealthOf(target: EntityExprInput): NumExpr {
  return { kind: "maxHealthOf", target } as NumExpr;
}

/** Construct a food-level expression: the player's food level in drumsticks (`food level of %player%`; 10 is full). */
export function foodLevelOf(target: EntityExprInput): NumExpr {
  return { kind: "foodLevelOf", target } as NumExpr;
}

/** Construct a saturation expression: the player's saturation, unscaled (`saturation of %player%`). */
export function saturationOf(target: EntityExprInput): NumExpr {
  return { kind: "saturationOf", target } as NumExpr;
}

/** Construct a game-mode expression: the player's game mode as its name text (`gamemode of %player%`). For comparisons use gameModeType — a plain text never compares equal in the original. */
export function gameModeOf(target: PlayerExprInput): Expr {
  return { kind: "gameModeOf", target };
}

const GAME_MODE_NAMES: ReadonlySet<string> = new Set([
  "survival",
  "creative",
  "adventure",
  "spectator",
]);

/** Construct a game-mode literal (survival / creative / adventure / spectator): the value gameModeOf compares against and setGameMode writes. Emitted bare, as the original's gamemode literals are. */
export function gameModeType(name: GameModeName): Expr {
  if (!GAME_MODE_NAMES.has(name)) {
    throw new RangeError(`invalid game mode name: ${String(name)}`);
  }
  return { kind: "gameModeType", name };
}

/** Construct an experience expression: the player's total experience points (`experience of %player%`). */
export function experienceOf(target: EntityExprInput): NumExpr {
  return { kind: "experienceOf", target } as NumExpr;
}

/** Construct a level expression: the player's experience level (`level of %player%`). */
export function levelOf(target: EntityExprInput): NumExpr {
  return { kind: "levelOf", target } as NumExpr;
}

/** Construct a set-health statement (`set health of <target> to <value>`), in hearts; clamps to the maximum, 0 kills. */
export function setHealth(target: EntityExprInput, value: NumArg): Stmt {
  return withLoc({ kind: "setHealth", target, value: toNumExpr(value) });
}

/** Construct a set-max-health statement (`set max health of <target> to <value>`), in hearts; rewrites the attribute base, current health untouched. */
export function setMaxHealth(target: EntityExprInput, value: NumArg): Stmt {
  return withLoc({ kind: "setMaxHealth", target, value: toNumExpr(value) });
}

/** Construct a set-food-level statement (`set food level of <target> to <value>`), in drumsticks; rounds to whole food points. */
export function setFoodLevel(target: EntityExprInput, value: NumArg): Stmt {
  return withLoc({ kind: "setFoodLevel", target, value: toNumExpr(value) });
}

/** Construct a set-saturation statement (`set saturation of <target> to <value>`), unscaled; not clamped to the food level. */
export function setSaturation(target: EntityExprInput, value: NumArg): Stmt {
  return withLoc({ kind: "setSaturation", target, value: toNumExpr(value) });
}

/** Construct a set-game-mode statement (`set gamemode of <target> to creative`): the mode is a literal name. */
export function setGameMode(target: PlayerExprInput, name: GameModeName): Stmt {
  if (!GAME_MODE_NAMES.has(name)) {
    throw new RangeError(`invalid game mode name: ${String(name)}`);
  }
  return withLoc({ kind: "setGameMode", target, name });
}

/** Construct a set-experience statement (`set experience of <target> to <value>`): sets the total points exactly; level and progress are re-derived. */
export function setExperience(target: EntityExprInput, value: NumArg): Stmt {
  return withLoc({ kind: "setExperience", target, value: toNumExpr(value) });
}

/** Construct a set-level statement (`set level of <target> to <value>`): sets the experience level, keeping the progress fraction. */
export function setLevel(target: EntityExprInput, value: NumArg): Stmt {
  return withLoc({ kind: "setLevel", target, value: toNumExpr(value) });
}

/** Construct a heal statement (`heal <target>` or `heal <target> by <amount>`): without an amount, refills to full; with one, heals that many hearts. */
export function heal(target: EntityExprInput, amount?: NumArg): Stmt {
  return amount === undefined
    ? withLoc({ kind: "heal", target })
    : withLoc({ kind: "heal", target, amount: toNumExpr(amount) });
}

const ADDABLE_STATE_KINDS: ReadonlySet<string> = new Set([
  "healthOf",
  "foodLevelOf",
  "experienceOf",
  "levelOf",
]);

function requireStateExpr(builder: string, expr: Expr): Expr {
  if (!ADDABLE_STATE_KINDS.has(expr.kind)) {
    throw new RangeError(
      `${builder} target must be a numeric state expression (healthOf / foodLevelOf / experienceOf / levelOf); use add() for variables`,
    );
  }
  return expr;
}

/** Construct an add-to-state statement (`add <value> to health of <target>`): Skript's generic add changer over a numeric state expression. */
export function addTo(expr: Expr, value: NumArg): Stmt {
  return withLoc({
    kind: "addToExpr",
    expr: requireStateExpr("addTo", expr),
    value: toNumExpr(value),
  });
}

/** Construct a remove-from-state statement (`remove <value> from food level of <target>`): Skript's generic remove changer over a numeric state expression. */
export function removeFrom(expr: Expr, value: NumArg): Stmt {
  return withLoc({
    kind: "removeFromExpr",
    expr: requireStateExpr("removeFrom", expr),
    value: toNumExpr(value),
  });
}

/**
 * The potion effect type names of the original (all probed
 * against Skript 2.17.1): the lowercase display names, spaces
 * included. "swiftness" is an accepted alias of "speed".
 */
const POTION_TYPES: ReadonlySet<string> = new Set([
  "absorption",
  "bad omen",
  "blindness",
  "conduit power",
  "darkness",
  "dolphin's grace",
  "fire resistance",
  "glowing",
  "haste",
  "health boost",
  "hero of the village",
  "hunger",
  "instant damage",
  "instant health",
  "invisibility",
  "jump boost",
  "levitation",
  "luck",
  "mining fatigue",
  "nausea",
  "night vision",
  "poison",
  "regeneration",
  "resistance",
  "slow falling",
  "slowness",
  "speed",
  "strength",
  "unluck",
  "water breathing",
  "weakness",
  "wither",
  "swiftness",
]);

function requirePotionType(name: string): string {
  const canonical = typeof name === "string" ? name.trim().toLowerCase().replace(/\s+/g, " ") : "";
  if (!POTION_TYPES.has(canonical)) {
    throw new RangeError(`invalid potion effect type: ${String(name)}`);
  }
  return canonical;
}

/**
 * Construct an apply-potion statement (`apply <type> [<level>] to
 * <target> [for <seconds> seconds]`). Options: `level` (default
 * 1) and `durationSeconds` (default: the original's 30 seconds).
 */
export function applyPotion(
  target: EntityExprInput,
  potion: string,
  options?: { level?: number; durationSeconds?: number },
): Stmt {
  const canonical = requirePotionType(potion);
  const level = options?.level;
  const durationSeconds = options?.durationSeconds;
  if (level !== undefined && (!Number.isInteger(level) || level < 1)) {
    throw new RangeError("potion level must be a positive integer");
  }
  if (
    durationSeconds !== undefined &&
    (!Number.isFinite(durationSeconds) || durationSeconds <= 0)
  ) {
    throw new RangeError("potion duration must be a positive number of seconds");
  }
  return withLoc({
    kind: "applyPotion",
    target,
    potion: canonical,
    ...(level !== undefined ? { level } : {}),
    ...(durationSeconds !== undefined ? { durationSeconds } : {}),
  });
}

/** Construct a remove-potion statement (`remove <type> from <target>`): removes one effect type. The original has no remove-all form. */
export function removePotion(target: EntityExprInput, potion: string): Stmt {
  return withLoc({ kind: "removePotion", target, potion: requirePotionType(potion) });
}

/** Test whether a player is sprinting. ENGINE-ONLY. */
export function isSprinting(target: PlayerExprInput): Cond {
  return { kind: "isSprinting", target };
}

/** Test whether an entity is gliding with an elytra. ENGINE-ONLY. */
export function isGliding(target: EntityExprInput): Cond {
  return { kind: "isGliding", target };
}

/** Test whether an entity is in water, if only with its feet. ENGINE-ONLY. */
export function isInWater(target: EntityExprInput): Cond {
  return { kind: "isInWater", target };
}

/** Test whether an entity is riding another one: a horse, a boat, a minecart, ... ENGINE-ONLY. */
export function isRiding(target: EntityExprInput): Cond {
  return { kind: "isRiding", target };
}

/**
 * Construct a show-experience statement: the player's experience bar shows
 * this progress (0 to 1) and this level, for a stamina bar, say. Their real
 * experience stays as it is, and the bar shows it again as soon as it
 * changes: show yours again then. ENGINE-ONLY.
 */
export function showExperience(target: PlayerExprInput, progress: NumArg, level: NumArg): Stmt {
  return withLoc({
    kind: "showExperience",
    target,
    progress: toNumExpr(progress),
    level: toNumExpr(level),
  });
}

/** Construct a show-real-experience statement: the experience bar shows the player's real experience again. ENGINE-ONLY. */
export function showRealExperience(target: PlayerExprInput): Stmt {
  return withLoc({ kind: "showRealExperience", target });
}
