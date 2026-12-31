import type { Emitters } from "../../emit-core.js";
import { emitValue, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    distanceBetween: (e) => `distance between ${emitValue(e.left)} and ${emitValue(e.right)}`,
  },
  stmt: {
    // A mob that looks into another world makes Paper throw, and Paper
    // removes the mob for it.
    lookAt: (s, prefix, path) => {
      const [entity, at] = [emitValue(s.target), emitValue(s.at)];
      return [
        own(`${prefix}if world of ${entity} is world of ${at}:`, path, s.loc),
        own(`${prefix}    make ${entity} look at ${at}`, path, s.loc),
      ];
    },
    moveTo: (s, prefix, path) => [
      own(
        `${prefix}make ${emitValue(s.target)} pathfind towards ${emitValue(s.to)} at speed ${emitValue(s.speed)}`,
        path,
        s.loc,
      ),
    ],
    // Skript's "target of" a player is what the player looks at, and
    // clearing that, also by setting it to nothing, deletes the entity.
    setTargetOf: (s, prefix, path) => {
      const mob = emitValue(s.target);
      const change =
        s.victim === undefined
          ? `clear target of ${mob}`
          : `set target of ${mob} to ${emitValue(s.victim)}`;
      return [
        own(`${prefix}if ${mob} is not a player:`, path, s.loc),
        own(`${prefix}    ${change}`, path, s.loc),
      ];
    },
    setNoDamageTicks: (s, prefix, path) => [
      own(
        `${prefix}set invulnerability time of ${emitValue(s.target)} to ${emitValue(s.time)}`,
        path,
        s.loc,
      ),
    ],
  },
};
