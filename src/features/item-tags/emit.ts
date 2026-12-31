import type { Emitters } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    itemTag: "engine-only",
  },
  cond: {
    hasItemTag: "engine-only",
  },
  stmt: {
    setItemTag: "engine-only",
  },
};
