import type { Emitters } from "../../emit-core.js";
import { emitValue, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    healthOf: (e) => `health of ${emitValue(e.target)}`,
    maxHealthOf: (e) => `max health of ${emitValue(e.target)}`,
    foodLevelOf: (e) => `food level of ${emitValue(e.target)}`,
    saturationOf: (e) => `saturation of ${emitValue(e.target)}`,
    gameModeOf: (e) => `gamemode of ${emitValue(e.target)}`,
    gameModeType: (e) => e.name,
    experienceOf: (e) => `experience of ${emitValue(e.target)}`,
    levelOf: (e) => `level of ${emitValue(e.target)}`,
  },
  cond: {
    isSprinting: "engine-only",
    isGliding: "engine-only",
    isInWater: "engine-only",
    isRiding: "engine-only",
  },
  stmt: {
    setHealth: (s, prefix, path) => [
      own(`${prefix}set health of ${emitValue(s.target)} to ${emitValue(s.value)}`, path, s.loc),
    ],
    setMaxHealth: (s, prefix, path) => [
      own(
        `${prefix}set max health of ${emitValue(s.target)} to ${emitValue(s.value)}`,
        path,
        s.loc,
      ),
    ],
    setFoodLevel: (s, prefix, path) => [
      own(
        `${prefix}set food level of ${emitValue(s.target)} to ${emitValue(s.value)}`,
        path,
        s.loc,
      ),
    ],
    setSaturation: (s, prefix, path) => [
      own(
        `${prefix}set saturation of ${emitValue(s.target)} to ${emitValue(s.value)}`,
        path,
        s.loc,
      ),
    ],
    setGameMode: (s, prefix, path) => [
      own(`${prefix}set gamemode of ${emitValue(s.target)} to ${s.name}`, path, s.loc),
    ],
    setExperience: (s, prefix, path) => [
      own(
        `${prefix}set experience of ${emitValue(s.target)} to ${emitValue(s.value)}`,
        path,
        s.loc,
      ),
    ],
    setLevel: (s, prefix, path) => [
      own(`${prefix}set level of ${emitValue(s.target)} to ${emitValue(s.value)}`, path, s.loc),
    ],
    heal: (s, prefix, path) => [
      own(
        s.amount !== undefined
          ? `${prefix}heal ${emitValue(s.target)} by ${emitValue(s.amount)}`
          : `${prefix}heal ${emitValue(s.target)}`,
        path,
        s.loc,
      ),
    ],
    addToExpr: (s, prefix, path) => [
      own(`${prefix}add ${emitValue(s.value)} to ${emitValue(s.expr)}`, path, s.loc),
    ],
    removeFromExpr: (s, prefix, path) => [
      own(`${prefix}remove ${emitValue(s.value)} from ${emitValue(s.expr)}`, path, s.loc),
    ],
    applyPotion: (s, prefix, path) => [
      own(
        `${prefix}apply ${s.potion}${s.level !== undefined && s.level !== 1 ? ` ${String(s.level)}` : ""} to ${emitValue(s.target)}${s.durationSeconds !== undefined ? ` for ${String(s.durationSeconds)} seconds` : ""}`,
        path,
        s.loc,
      ),
    ],
    removePotion: (s, prefix, path) => [
      own(`${prefix}remove ${s.potion} from ${emitValue(s.target)}`, path, s.loc),
    ],
    showExperience: "engine-only",
    showRealExperience: "engine-only",
  },
};
