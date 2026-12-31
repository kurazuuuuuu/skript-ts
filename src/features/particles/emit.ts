import type { Emitters } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  stmt: {
    spawnParticle: "engine-only",
    launchFirework: "engine-only",
  },
};
