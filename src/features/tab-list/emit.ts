import type { Emitters } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  stmt: {
    setTabList: "engine-only",
    setTabName: "engine-only",
    resetTabName: "engine-only",
    setTabOrder: "engine-only",
  },
};
