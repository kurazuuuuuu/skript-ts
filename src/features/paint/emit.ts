import type { Emitters } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    cuboidShape: "engine-only",
    sphereShape: "engine-only",
    cylinderShape: "engine-only",
    lineShape: "engine-only",
    uniformFill: "engine-only",
    mixFill: "engine-only",
    noiseFill: "engine-only",
  },
  stmt: {
    paint: "engine-only",
  },
};
