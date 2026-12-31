import type { Emitters } from "../../emit-core.js";
import { emitValue, own, typeList } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    smeltedItem: () => "smelted item",
  },
  stmt: {
    setSmeltedItem: (s, prefix, path) => [
      own(`${prefix}set the smelted item to ${emitValue(s.item)}`, path, s.loc),
    ],
  },
  event: {
    smelt: (f) => `on smelt${f?.ofTypes ? ` of ${typeList(f.ofTypes)}` : ""}`,
  },
};
