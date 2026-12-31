import type { Emitters } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    chunkTag: "engine-only",
  },
  cond: {
    hasChunkTag: "engine-only",
  },
  stmt: {
    setChunkTag: "engine-only",
    deleteChunkTag: "engine-only",
  },
};
