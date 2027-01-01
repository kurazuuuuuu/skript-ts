import type { Emitters } from "../../emit-core.js";
import { emitValue, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

// Every form was probed against the real Skript 2.17.1.
export const emitters: Emitters<Nodes> = {
  expr: {
    movedBlocks: () => "moved blocks",
    explodedBlocks: () => "exploded blocks",
    brewingResults: () => "brewing results",
    futureBlock: () => "future event-block",
    hangingEntity: () => "hanging entity",
    hangingRemover: () => "hanging remover",
  },
  stmt: {
    spareBlock: (s, prefix, path) => [
      own(`${prefix}remove ${emitValue(s.block)} from exploded blocks`, path, s.loc),
    ],
  },
  event: {
    bucketFill: () => "on bucket fill",
    bucketEmpty: () => "on bucket empty",
    pistonExtend: () => "on piston extend",
    pistonRetract: () => "on piston retract",
    explode: () => "on explode",
    blockFlow: () => "on block flow",
    blockIgnite: () => "on block ignition",
    blockBurn: () => "on block burn",
    pressurePlate: () => "on step on pressure plate",
    tripwire: () => "on tripwire",
    entityChangeBlock: () => "on entity change block",
    brew: () => "on brewing complete",
    hangingBreak: () => "on break of item frame or glow item frame or painting",
  },
};
