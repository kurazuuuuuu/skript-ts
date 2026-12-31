import type { Emitters } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    pastEventLocation: () => "past event-location",
    areaName: "engine-only",
  },
  cond: {
    inArea: "engine-only",
  },
  event: {
    move: () => "on player move",
    // Ext-events U3: area enter/leave are engine-only (the
    // original's region events need a regions plugin).
    areaEnter: "engine-only",
    areaLeave: "engine-only",
  },
  top: {
    defineArea: "engine-only",
  },
};
