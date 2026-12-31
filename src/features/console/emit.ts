import type { Emitters } from "../../emit-core.js";
import { emitText, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  stmt: {
    executeConsoleCommand: (s, prefix, path) => [
      own(`${prefix}execute console command ${emitText(s.command)}`, path, s.loc),
    ],
  },
};
