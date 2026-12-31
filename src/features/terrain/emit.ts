import type { Emitters } from "../../emit-core.js";
import { emitValue } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

/** A variable that no script sets: "no value" in an expression. */
const NOTHING = "{_skript-ts-nothing}";

export const emitters: Emitters<Nodes> = {
  expr: {
    // Skript loads the chunk to look for the block, while the server waits,
    // so ask first. A block's y is that of its center.
    surfaceY: (e) => {
      const world = e.world === undefined ? "" : `, ${emitValue(e.world)}`;
      const column = `location(${emitValue(e.x)}, 0, ${emitValue(e.z)}${world})`;
      return `(((y-coordinate of highest block at ${column}) + 0.5) if chunk at ${column} is loaded else ${NOTHING})`;
    },
    // Without a world Skript throws, and the trigger ends. concat() makes
    // a text of the biome.
    biomeOf: (e) => {
      const place = emitValue(e.target);
      return `(concat(biome at ${place}) if world of ${place} is set else ${NOTHING})`;
    },
  },
};
