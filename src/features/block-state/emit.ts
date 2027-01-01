import type { Emitters } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    blockDataOf: "engine-only",
  },
  stmt: {
    setBlockData: "engine-only",
  },
};
