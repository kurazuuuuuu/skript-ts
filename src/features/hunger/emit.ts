import type { Emitters } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    regainAmount: "engine-only",
    regainReason: "engine-only",
    foodChange: "engine-only",
    exhaustionOf: "engine-only",
    nutritionOf: "engine-only",
  },
  cond: {
    eatingFood: "engine-only",
  },
  stmt: {
    setRegainAmount: "engine-only",
    setExhaustion: "engine-only",
  },
  event: {
    regain: "engine-only",
    foodChange: "engine-only",
    exhaust: "engine-only",
  },
};
