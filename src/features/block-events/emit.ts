import type { Emitters } from "../../emit-core.js";
import { typeList } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    clickedEntity: () => "clicked entity",
    clickedHand: "engine-only",
  },
  event: {
    blockBreak: (f) => `on block break${f?.ofTypes ? ` of ${typeList(f.ofTypes)}` : ""}`,
    blockPlace: (f) => `on block place${f?.ofTypes ? ` of ${typeList(f.ofTypes)}` : ""}`,
    rightClick: (f, t) => {
      const base = t.event === "rightClick" ? "on right click" : "on left click";
      const on = f?.onTypes
        ? ` on ${typeList(f.onTypes)}`
        : f?.onEntityTypes
          ? ` on ${typeList(f.onEntityTypes)}`
          : "";
      const withPart = f?.withTypes ? ` with ${typeList(f.withTypes)}` : "";
      return `${base}${on}${withPart}`;
    },
    leftClick: (f, t) => {
      const base = t.event === "rightClick" ? "on right click" : "on left click";
      const on = f?.onTypes
        ? ` on ${typeList(f.onTypes)}`
        : f?.onEntityTypes
          ? ` on ${typeList(f.onEntityTypes)}`
          : "";
      const withPart = f?.withTypes ? ` with ${typeList(f.withTypes)}` : "";
      return `${base}${on}${withPart}`;
    },
  },
};
