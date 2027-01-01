import type { Emitters } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  event: {
    leavesDecay: () => "on leaves decay",
  },
};
