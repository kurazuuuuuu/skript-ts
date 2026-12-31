import type { Emitters } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    sidebarTitle: "engine-only",
    sidebarLine: "engine-only",
    sidebarLineCount: "engine-only",
  },
  cond: {
    hasSidebar: "engine-only",
  },
  stmt: {
    setSidebar: "engine-only",
    clearSidebar: "engine-only",
  },
};
