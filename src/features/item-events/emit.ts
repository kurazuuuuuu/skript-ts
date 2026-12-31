import type { Emitters } from "../../emit-core.js";
import { emitValue, typeList } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    droppedItemEntity: () => "event-dropped item",
    itemOfEntity: (e) =>
      e.target.kind === "arith"
        ? `item of (${emitValue(e.target)})`
        : `item of ${emitValue(e.target)}`,
  },
  event: {
    pickup: (f) => `on pick up${f?.ofTypes ? ` of ${typeList(f.ofTypes)}` : ""}`,
    drop: (f) => `on drop${f?.ofTypes ? ` of ${typeList(f.ofTypes)}` : ""}`,
    entityPickup: (f) => `on entity pick up${f?.ofTypes ? ` of ${typeList(f.ofTypes)}` : ""}`,
    entityDrop: (f) => `on entity drop${f?.ofTypes ? ` of ${typeList(f.ofTypes)}` : ""}`,
  },
};
