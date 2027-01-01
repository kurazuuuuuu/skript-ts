import type { Emitters } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    changeCause: "engine-only",
    changeSource: "engine-only",
  },
  event: {
    blockChange: "engine-only",
    crafterCraft: "engine-only",
    campfireCook: "engine-only",
  },
};
