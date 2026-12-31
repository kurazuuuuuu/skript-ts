import type { Emitters } from "../../emit-core.js";
import { emitValue, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    distanceBetween: (e) => `distance between ${emitValue(e.left)} and ${emitValue(e.right)}`,
  },
  stmt: {
    lookAt: (s, prefix, path) => [
      own(`${prefix}make ${emitValue(s.target)} look at ${emitValue(s.at)}`, path, s.loc),
    ],
    moveTo: (s, prefix, path) => [
      own(
        `${prefix}make ${emitValue(s.target)} pathfind towards ${emitValue(s.to)} at speed ${emitValue(s.speed)}`,
        path,
        s.loc,
      ),
    ],
    setTargetOf: (s, prefix, path) => [
      own(
        s.victim === undefined
          ? `${prefix}clear target of ${emitValue(s.target)}`
          : `${prefix}set target of ${emitValue(s.target)} to ${emitValue(s.victim)}`,
        path,
        s.loc,
      ),
    ],
    setNoDamageTicks: (s, prefix, path) => [
      own(
        `${prefix}set invulnerability time of ${emitValue(s.target)} to ${emitValue(s.time)}`,
        path,
        s.loc,
      ),
    ],
  },
};
