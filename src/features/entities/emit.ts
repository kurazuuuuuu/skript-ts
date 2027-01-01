import type { Emitters } from "../../emit-core.js";
import { emitValue, escapeText, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    lastSpawnedEntity: () => "last spawned entity",
    fallDistanceOf: (e) => `fall distance of ${emitValue(e.target)}`,
    equipmentOf: (e) => {
      // Armor slots use the original's armor forms; the
      // hands use its tool forms (both defined over living
      // entities in the original).
      switch (e.slot) {
        case "mainhand":
          return `tool of ${emitValue(e.target)}`;
        case "offhand":
          return `offhand tool of ${emitValue(e.target)}`;
        default:
          return `${e.slot} of ${emitValue(e.target)}`;
      }
    },
    customNameOf: (e) => `custom name of ${emitValue(e.target)}`,
    attributeOf: (e) => `${e.attribute} attribute of ${emitValue(e.target)}`,
    totalAttributeOf: "engine-only",
    velocityComponentOf: (e) => `${e.axis} component of velocity of ${emitValue(e.target)}`,
  },
  cond: {
    hasAi: (c, negated) =>
      negated
        ? `artificial intelligence of ${emitValue(c.target)} is not true`
        : `artificial intelligence of ${emitValue(c.target)} is true`,
    hasEntityTag: (c, negated) =>
      negated
        ? `scoreboard tags of ${emitValue(c.target)} does not contain "${escapeText(c.tag)}"`
        : `scoreboard tags of ${emitValue(c.target)} contains "${escapeText(c.tag)}"`,
    customNameVisible: (c, negated) =>
      negated
        ? `${emitValue(c.target)}'s custom name is not visible`
        : `${emitValue(c.target)}'s custom name is visible`,
  },
  stmt: {
    setEquipment: (s, prefix, path) => [
      own(
        `${prefix}set ${s.slot === "mainhand" ? "tool" : s.slot === "offhand" ? "offhand tool" : s.slot} of ${emitValue(s.target)} to ${emitValue(s.item)}`,
        path,
        s.loc,
      ),
    ],
    setCustomName: (s, prefix, path) => [
      own(
        `${prefix}set custom name of ${emitValue(s.target)} to ${emitValue(s.name)}`,
        path,
        s.loc,
      ),
    ],
    // For a variable, Skript mostly ignores a plain `delete custom name
    // of {_e}` (probed). `random entity out of` gives it the type.
    clearCustomName: (s, prefix, path) => [
      own(
        `${prefix}delete custom name of random entity out of ${emitValue(s.target)}`,
        path,
        s.loc,
      ),
    ],
    setCustomNameVisible: (s, prefix, path) => {
      // The original has no "set ... visibility" form
      // (probed); its toggles are the show / hide effects.
      return [
        own(
          `${prefix}${s.visible ? "show" : "hide"} custom name of ${emitValue(s.target)}`,
          path,
          s.loc,
        ),
      ];
    },
    setAi: (s, prefix, path) => [
      own(
        `${prefix}set artificial intelligence of ${emitValue(s.target)} to ${s.enabled ? "true" : "false"}`,
        path,
        s.loc,
      ),
    ],
    addEntityTag: (s, prefix, path) => [
      own(
        `${prefix}add "${escapeText(s.tag)}" to scoreboard tags of ${emitValue(s.target)}`,
        path,
        s.loc,
      ),
    ],
    removeEntityTag: (s, prefix, path) => [
      own(
        `${prefix}remove "${escapeText(s.tag)}" from scoreboard tags of ${emitValue(s.target)}`,
        path,
        s.loc,
      ),
    ],
    setAttribute: (s, prefix, path) => [
      own(
        `${prefix}set ${s.attribute} attribute of ${emitValue(s.target)} to ${emitValue(s.value)}`,
        path,
        s.loc,
      ),
    ],
    setAttributeModifier: "engine-only",
    removeAttributeModifier: "engine-only",
    setVelocity: (s, prefix, path) => [
      own(
        `${prefix}set velocity of ${emitValue(s.target)} to vector(${emitValue(s.x)}, ${emitValue(s.y)}, ${emitValue(s.z)})`,
        path,
        s.loc,
      ),
    ],
    setFallDistance: (s, prefix, path) => [
      own(
        `${prefix}set fall distance of ${emitValue(s.target)} to ${emitValue(s.value)}`,
        path,
        s.loc,
      ),
    ],
    spawnEntity: (s, prefix, path) => [
      own(
        `${prefix}spawn ${s.count !== undefined && s.count !== 1 ? `${String(s.count)} of ` : ""}${s.entityType} at ${emitValue(s.at)}`,
        path,
        s.loc,
      ),
    ],
    dropItem: (s, prefix, path) => [
      own(`${prefix}drop ${emitValue(s.item)} at ${emitValue(s.at)}`, path, s.loc),
    ],
  },
};
