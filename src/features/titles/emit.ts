import type { Expr } from "../../ast.js";
import type { Emitters } from "../../emit-core.js";
import { emitText, emitValue, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  stmt: {
    sendTitle: (s, prefix, path) => {
      // The timing tail comes after the target (probed:
      // `for` before `to` is a parse error), in stay /
      // fade-in / fade-out order; the fade-out is joined
      // with "and" only when a fade-in precedes it. A
      // statement with neither part is meaningless (the
      // builders cannot produce one) — reject it here
      // instead of crashing inside emitText (phase 27,
      // review item R-2).
      if (s.title === undefined && s.subtitle === undefined) {
        const suffix = s.loc ? ` (at ${s.loc.file}:${s.loc.line}:${s.loc.column})` : "";
        throw new Error(`sendTitle statement has neither a title nor a subtitle${suffix}`);
      }
      let tail = "";
      if (s.stay !== undefined) tail += ` for ${emitValue(s.stay)}`;
      if (s.fadeIn !== undefined) tail += ` with fadein ${emitValue(s.fadeIn)}`;
      if (s.fadeOut !== undefined) {
        tail +=
          s.fadeIn !== undefined
            ? ` and fade out ${emitValue(s.fadeOut)}`
            : ` with fade out ${emitValue(s.fadeOut)}`;
      }
      const head =
        s.title !== undefined
          ? `send title ${emitText(s.title)}${s.subtitle !== undefined ? ` with subtitle ${emitText(s.subtitle)}` : ""} to ${emitValue(s.target)}`
          : `send subtitle ${emitText(s.subtitle as Expr)} to ${emitValue(s.target)}`;
      return [own(`${prefix}${head}${tail}`, path, s.loc)];
    },
    sendActionBar: (s, prefix, path) => [
      own(`${prefix}send action bar ${emitText(s.message)} to ${emitValue(s.target)}`, path, s.loc),
    ],
    clearTitle: (s, prefix, path) => [
      own(`${prefix}${s.reset ? "reset" : "clear"} title of ${emitValue(s.target)}`, path, s.loc),
    ],
  },
};
