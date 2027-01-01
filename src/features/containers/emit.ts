import type { Emitters } from "../../emit-core.js";
import { emitValue } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    enderChestOf: (e) => `${emitValue(e.target)}'s ender chest`,
    itemsIn: (e) => `items in ${emitValue(e.inventory)}`,
    contentsOf: "engine-only",
    withContents: "engine-only",
  },
};
