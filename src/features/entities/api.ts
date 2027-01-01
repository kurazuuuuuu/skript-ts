import type {
  Cond,
  EntityExpr,
  EntityExprInput,
  Expr,
  ItemExpr,
  ItemExprInput,
  PlaceExprInput,
  NumArg,
  NumExpr,
  PlayerExpr,
  Stmt,
  TextExpr,
} from "../../ast.js";
import { requireEntityType, toNumExpr, withLoc } from "../../builder.js";
import type { AttributeOperation } from "./ast.js";

export type { AttributeOperation } from "./ast.js";

/** Construct a last-spawned-entity expression: the entity the most recent spawn created (`last spawned entity`). */
export function lastSpawnedEntity(): EntityExpr {
  return { kind: "lastSpawnedEntity" } as EntityExpr;
}

/** Construct a fall-distance expression: how many blocks an entity has fallen since it last stood on something. */
export function fallDistanceOf(target: EntityExprInput): NumExpr {
  return { kind: "fallDistanceOf", target } as NumExpr;
}

/** Construct a set-fall-distance statement. The damage of a landing depends on the distance, and teleport() leaves it as it is: set it to 0 after moving somebody who falls. */
export function setFallDistance(target: EntityExprInput, blocks: NumArg): Stmt {
  return withLoc({ kind: "setFallDistance", target, value: toNumExpr(blocks) });
}

// ---------------------------------------------------------------------------
// Entity equipment, custom name, AI, scoreboard tags, general
// attributes and velocity (ext-entity wave, feedback D).
// Drafted with Ollama (deepseek-v4.1-flash) and finished by
// hand; semantics probed against the real Skript 2.17.1 (see
// the lane findings for the probe rounds and for which units
// are core and which are engine-only):
//
// - Equipment: equipmentOf / setEquipment address one slot of
//   a living entity. The armor slots emit the original's armor
//   forms (`helmet of %entity%` ...); the hands emit its tool
//   forms over living entities (`tool of %entity%` /
//   `offhand tool of %entity%`) — the same reads toolOf /
//   offHandToolOf give for players, generalized: toolOf stays
//   as the player-spelled convenience, equipmentOf is the
//   entity-general form (they coexist; for a player target and
//   the mainhand slot they read the same live hand). An empty
//   armor slot has no value; an empty hand reads as air.
// - Custom name: customNameOf / setCustomName /
//   setCustomNameVisible are the entity's name-tag name — a
//   different thing from a player's account name (nameOf) or
//   an item's display name (also nameOf), kept distinct in the
//   API names on purpose.
// - Attributes: attributeOf reads the TOTAL value and
//   setAttribute writes the BASE value of one validated
//   attribute literal, in raw Bukkit units (see ast.ts —
//   "max health" here is hit points, unlike maxHealthOf's
//   hearts).
// - Velocity: the original's velocity is a vector and the
//   subset has no vector type, so reads are per-component
//   (velocityComponentOf) and the write takes the three
//   components (setVelocity) — together they cover the main
//   practical use (knockback / launching) without inventing a
//   vector value type.
// ---------------------------------------------------------------------------

/** An equipment slot name for equipmentOf / setEquipment. */
export type EquipmentSlotName =
  | "helmet"
  | "chestplate"
  | "leggings"
  | "boots"
  | "mainhand"
  | "offhand";

const EQUIPMENT_SLOTS: readonly string[] = [
  "helmet",
  "chestplate",
  "leggings",
  "boots",
  "mainhand",
  "offhand",
];

function requireEquipmentSlot(slot: string): string {
  if (!EQUIPMENT_SLOTS.includes(slot)) {
    throw new RangeError(`invalid equipment slot: ${String(slot)}`);
  }
  return slot;
}

/** Construct an equipment expression: the item in one equipment slot of a living entity (`helmet of <target>`, `tool of <target>` for the main hand). An empty slot reads as the air item. */
export function equipmentOf(target: EntityExprInput, slot: EquipmentSlotName): ItemExpr {
  return { kind: "equipmentOf", target, slot: requireEquipmentSlot(slot) } as ItemExpr;
}

/** Construct a set-equipment statement (`set helmet of <target> to <item>`): write an item into one equipment slot of a living entity; an item expression with no value clears the slot. */
export function setEquipment(
  target: EntityExprInput,
  slot: EquipmentSlotName,
  itemValue: ItemExprInput,
): Stmt {
  return withLoc({
    kind: "setEquipment",
    target,
    slot: requireEquipmentSlot(slot),
    item: itemValue,
  });
}

/** Construct a custom-name expression: an entity's custom (name-tag) name, or no value when unnamed. A player's is their display name (nameOf is the account name), an item's is its name. */
export function customNameOf(target: EntityExprInput | ItemExprInput): TextExpr {
  return { kind: "customNameOf", target } as TextExpr;
}

/** Construct a set-custom-name statement: rename an entity (its name-tag name) and make the name visible. For a player it is the display name. An empty text stays an empty name: use clearCustomName to take the name away. Do not pass a name with no value: what Skript does then varies. */
export function setCustomName(target: EntityExprInput, name: Expr): Stmt {
  return withLoc({ kind: "setCustomName", target, name });
}

/** Construct a clear-custom-name statement: the entity has no custom name any more, and the name tag is hidden. Not for a player: give them their own name back with `setCustomName(p, nameOf(p))`. */
export function clearCustomName<T extends EntityExprInput>(
  target: T extends PlayerExpr ? never : T,
): Stmt {
  return withLoc({ kind: "clearCustomName", target });
}

/** Construct a set-custom-name-visible statement: show or hide an entity's custom name tag (the original's `show/hide custom name of <target>` effects). */
export function setCustomNameVisible(target: EntityExprInput, visible: boolean): Stmt {
  return withLoc({ kind: "setCustomNameVisible", target, visible });
}

/** Construct a custom-name-visible condition: the entity's custom name tag is currently visible. False for a non-entity target. */
export function customNameVisible(target: EntityExprInput): Cond {
  return { kind: "customNameVisible", target };
}

/** Construct a has-AI condition: the living entity currently has its AI enabled. False for a non-living target. */
export function hasAi(target: EntityExprInput): Cond {
  return { kind: "hasAi", target };
}

/** Construct a set-AI statement: enable or disable a living entity's AI (a disabled mob stands still and does not act). */
export function setAi(target: EntityExprInput, enabled: boolean): Stmt {
  return withLoc({ kind: "setAi", target, enabled });
}

function requireEntityTag(tag: string): string {
  if (typeof tag !== "string" || tag.trim() === "") {
    throw new RangeError("entity tag must be a non-empty string");
  }
  return tag;
}

/** Construct an add-entity-tag statement: add a scoreboard tag to an entity. */
export function addEntityTag(target: EntityExprInput, tag: string): Stmt {
  return withLoc({ kind: "addEntityTag", target, tag: requireEntityTag(tag) });
}

/** Construct a remove-entity-tag statement: remove a scoreboard tag from an entity. */
export function removeEntityTag(target: EntityExprInput, tag: string): Stmt {
  return withLoc({ kind: "removeEntityTag", target, tag: requireEntityTag(tag) });
}

/** Construct a has-entity-tag condition: the entity carries the given scoreboard tag. */
export function hasEntityTag(target: EntityExprInput, tag: string): Cond {
  return { kind: "hasEntityTag", target, tag: requireEntityTag(tag) };
}

/** An attribute name for attributeOf / setAttribute: a validated literal, mapped to the matching Bukkit attribute. */
export type AttributeName =
  | "attack damage"
  | "movement speed"
  | "armor"
  | "armor toughness"
  | "knockback resistance"
  | "max health"
  | "attack speed"
  | "follow range"
  | "scale"
  | "step height";

const ATTRIBUTE_NAMES: readonly string[] = [
  "attack damage",
  "movement speed",
  "armor",
  "armor toughness",
  "knockback resistance",
  "max health",
  "attack speed",
  "follow range",
  "scale",
  "step height",
];

function requireAttributeName(attribute: string): string {
  if (!ATTRIBUTE_NAMES.includes(attribute)) {
    throw new RangeError(`invalid attribute name: ${String(attribute)}`);
  }
  return attribute;
}

/** Construct an attribute expression: the BASE value of one attribute of a living entity, in raw Bukkit units (`attack damage attribute of <target>`). "max health" reads hit points here — use maxHealthOf for hearts. No value when the entity lacks the attribute. */
export function attributeOf(target: EntityExprInput, attribute: AttributeName): NumExpr {
  return { kind: "attributeOf", target, attribute: requireAttributeName(attribute) } as NumExpr;
}

/** Construct a set-attribute statement: write the BASE value of one attribute of a living entity, in raw Bukkit units. */
export function setAttribute(
  target: EntityExprInput,
  attribute: AttributeName,
  value: NumArg,
): Stmt {
  return withLoc({
    kind: "setAttribute",
    target,
    attribute: requireAttributeName(attribute),
    value: toNumExpr(value),
  });
}

/** Construct a total-attribute expression: the value of one attribute with everything that modifies it (equipment, effects, sprinting, setAttributeModifier), in raw Bukkit units. No value when the entity lacks the attribute. ENGINE-ONLY. */
export function totalAttributeOf(target: EntityExprInput, attribute: AttributeName): NumExpr {
  return {
    kind: "totalAttributeOf",
    target,
    attribute: requireAttributeName(attribute),
  } as NumExpr;
}

const ATTRIBUTE_OPERATIONS: readonly string[] = ["add", "add share", "multiply"];

function requireModifierName(name: string): string {
  if (typeof name !== "string" || !/^[a-z0-9_./-]+$/.test(name)) {
    throw new RangeError(
      `invalid attribute modifier name: ${String(name)} (use a-z, 0-9, "_", ".", "/" and "-")`,
    );
  }
  return name;
}

/**
 * Construct a set-attribute-modifier statement: change one attribute of a
 * living entity for a while, next to what else modifies it. `name` is yours
 * to choose; the same name on the same attribute replaces the modifier.
 *
 * - "add": the amount is added to the base value.
 * - "add share": this share of the base value, with what was added to it, is
 *   added; 0.3 is 30 % more, and two such modifiers are 60 % more.
 * - "multiply": all of that is multiplied by the amount; 1.3 is 30 % more.
 *
 * It is never saved: it is gone when the player leaves or the mob is unloaded,
 * and when the server stops, however it stops. A player who dies and respawns
 * keeps it. ENGINE-ONLY.
 */
export function setAttributeModifier(
  target: EntityExprInput,
  attribute: AttributeName,
  name: string,
  operation: AttributeOperation,
  amount: NumArg,
): Stmt {
  if (!ATTRIBUTE_OPERATIONS.includes(operation)) {
    throw new RangeError(`invalid attribute operation: ${String(operation)}`);
  }
  return withLoc({
    kind: "setAttributeModifier",
    target,
    attribute: requireAttributeName(attribute),
    name: requireModifierName(name),
    operation,
    amount: toNumExpr(amount),
  });
}

/** Construct a remove-attribute-modifier statement: take away what setAttributeModifier() added under this name. ENGINE-ONLY. */
export function removeAttributeModifier(
  target: EntityExprInput,
  attribute: AttributeName,
  name: string,
): Stmt {
  return withLoc({
    kind: "removeAttributeModifier",
    target,
    attribute: requireAttributeName(attribute),
    name: requireModifierName(name),
  });
}

/** Construct a velocity-component expression: one axis ("x" / "y" / "z") of an entity's velocity, in blocks per tick. */
export function velocityComponentOf(target: EntityExprInput, axis: "x" | "y" | "z"): NumExpr {
  if (axis !== "x" && axis !== "y" && axis !== "z") {
    throw new RangeError(`invalid velocity axis: ${String(axis)}`);
  }
  return { kind: "velocityComponentOf", target, axis } as NumExpr;
}

/** Construct a set-velocity statement: replace an entity's velocity with the given x / y / z components, in blocks per tick (the knockback / launch write). */
export function setVelocity(target: EntityExprInput, x: NumArg, y: NumArg, z: NumArg): Stmt {
  return withLoc({
    kind: "setVelocity",
    target,
    x: toNumExpr(x),
    y: toNumExpr(y),
    z: toNumExpr(z),
  });
}

/**
 * Construct a spawn statement (`spawn [<count> of] <type> at
 * <at>`): spawn entities of the named type at a location or at
 * an entity. The last spawned entity is readable afterwards via
 * lastSpawnedEntity(). The count defaults to 1.
 */
export function spawnEntity(entityType: string, at: PlaceExprInput, count?: number): Stmt {
  const canonical = requireEntityType(entityType);
  if (count !== undefined && (!Number.isInteger(count) || count < 1)) {
    throw new RangeError("spawn count must be a positive integer");
  }
  return withLoc({
    kind: "spawnEntity",
    entityType: canonical,
    at,
    ...(count !== undefined ? { count } : {}),
  });
}

/** Construct a drop-item statement (`drop <item> at <at>`): drop an item-valued expression at a location or at an entity. */
export function dropItem(itemValue: ItemExprInput, at: PlaceExprInput): Stmt {
  return withLoc({ kind: "dropItem", item: itemValue, at });
}
