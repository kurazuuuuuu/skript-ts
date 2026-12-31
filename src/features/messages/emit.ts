import type { Emitters } from "../../emit-core.js";
import { emitText, emitValue, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  stmt: {
    send: (s, prefix, path) => [
      own(`${prefix}send ${emitText(s.message)} to ${emitValue(s.target)}`, path, s.loc),
    ],
    broadcast: (s, prefix, path) => [own(`${prefix}broadcast ${emitText(s.message)}`, path, s.loc)],
  },
};
