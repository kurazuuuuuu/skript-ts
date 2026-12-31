import type { Emitters } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  stmt: {
    sendChoices: "engine-only",
  },
};
