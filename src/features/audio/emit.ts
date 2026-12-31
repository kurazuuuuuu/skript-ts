import type { Emitters } from "../../emit-core.js";
import { emitValue, escapeText, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  stmt: {
    playSound: (s, prefix, path) => [
      own(
        `${prefix}play sound "${escapeText(s.name)}"` +
          (s.category !== undefined ? ` in ${s.category} category` : "") +
          (s.volume !== undefined ? ` with volume ${emitValue(s.volume)}` : "") +
          (s.pitch !== undefined ? ` with pitch ${emitValue(s.pitch)}` : "") +
          ` at ${emitValue(s.at)}` +
          (s.to !== undefined ? ` to ${emitValue(s.to)}` : ""),
        path,
        s.loc,
      ),
    ],
    stopSound: (s, prefix, path) => [
      own(
        `${prefix}stop ${s.name !== undefined ? `sound "${escapeText(s.name)}"` : "all sounds"}` +
          (s.category !== undefined ? ` in ${s.category} category` : "") +
          ` for ${emitValue(s.target)}`,
        path,
        s.loc,
      ),
    ],
  },
};
