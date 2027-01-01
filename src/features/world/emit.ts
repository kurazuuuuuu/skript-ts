import type { Emitters } from "../../emit-core.js";
import { emitValue, escapeText, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    locationOf: (e) => `location of ${emitValue(e.target)}`,
    worldOf: (e) => `world of ${emitValue(e.target)}`,
    blockAt: (e) => `block at ${emitValue(e.location)}`,
    locationAt: (e) => {
      const at = `location(${emitValue(e.x)}, ${emitValue(e.y)}, ${emitValue(e.z)}`;
      if (e.yaw === undefined && e.pitch === undefined) {
        return e.world !== undefined ? `${at}, ${emitValue(e.world)})` : `${at})`;
      }
      // With a facing, Skript's location() takes the world before the
      // angles. Bare `world` there is the event's world, not the main
      // one (probed: it fails inside a function), so the main world is
      // spelled through the three-argument location(), which is main.
      const world = e.world !== undefined ? emitValue(e.world) : "world of location(0, 0, 0)";
      const yaw = e.yaw !== undefined ? emitValue(e.yaw) : "0";
      return e.pitch !== undefined
        ? `${at}, ${world}, ${yaw}, ${emitValue(e.pitch)})`
        : `${at}, ${world}, ${yaw})`;
    },
    xOf: (e) => `x-coordinate of ${emitValue(e.target)}`,
    yOf: (e) => `y-coordinate of ${emitValue(e.target)}`,
    zOf: (e) => `z-coordinate of ${emitValue(e.target)}`,
    yawOf: (e) => `yaw of ${emitValue(e.target)}`,
    pitchOf: (e) => `pitch of ${emitValue(e.target)}`,
    offsetLoc: (e) =>
      `${emitValue(e.location)} ~ vector(${emitValue(e.dx)}, ${emitValue(e.dy)}, ${emitValue(e.dz)})`,
    relativeBlock: (e) => {
      // The direction phrase shapes differ per direction
      // (all probed): `block [n] above %target%` and
      // `block [n] behind %target%` take no "of"; the
      // cardinals and front do (`block [n] north of
      // %target%`, `block [n] in front of %target%`).
      const count =
        e.amount.kind === "number" && e.amount.value === 1 ? "" : `${emitValue(e.amount)} `;
      switch (e.direction) {
        case "above":
        case "below":
        case "behind":
          return `block ${count}${e.direction} ${emitValue(e.target)}`;
        case "front":
          return `block ${count}in front of ${emitValue(e.target)}`;
        default:
          return `block ${count}${e.direction} of ${emitValue(e.target)}`;
      }
    },
    world: (e) => `world "${escapeText(e.name)}"`,
    worldTime: (e) => `time in ${emitValue(e.world)}`,
    clockTime: (e) => e.text,
    worldWeather: (e) => `weather in ${emitValue(e.world)}`,
    weatherType: (e) => e.name,
    // Engine-only (probed: Skript 2.17.1 has no working form on Paper 1.21.11).
    gameRuleOf: "engine-only",
  },
  stmt: {
    teleport: (s, prefix, path) => [
      own(`${prefix}teleport ${emitValue(s.target)} to ${emitValue(s.location)}`, path, s.loc),
    ],
    setBlock: (s, prefix, path) => [
      own(`${prefix}set block at ${emitValue(s.location)} to ${emitValue(s.item)}`, path, s.loc),
    ],
    setWorldTime: (s, prefix, path) => [
      own(`${prefix}set time in ${emitValue(s.world)} to ${emitValue(s.value)}`, path, s.loc),
    ],
    setWorldWeather: (s, prefix, path) => [
      own(`${prefix}set weather in ${emitValue(s.world)} to ${s.name}`, path, s.loc),
    ],
    setGameRule: "engine-only",
  },
};
