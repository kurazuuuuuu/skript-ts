import type { Emitters } from "../../emit-core.js";
import { emitBlock, emitValue, own } from "../../emit-core.js";
import { emitExtension } from "../../extension.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    extExpr: (e) => emitExtension(e.kind, e.id, e.args, emitValue),
  },
  cond: {
    extCond: (c, negated) => emitExtension(c.kind, c.id, c.args, emitValue, negated),
  },
  stmt: {
    extStmt: (s, prefix, path) =>
      emitExtension(s.kind, s.id, s.args, emitValue)
        .split("\n")
        .map((line) => own(`${prefix}${line}`, path, s.loc)),
  },
  top: {
    extEvent: (t, path) => {
      const base = emitExtension(t.kind, t.id, t.args, emitValue);
      const header = t.priority === undefined ? `${base}:` : `${base} with priority ${t.priority}:`;
      return [own(header, path, t.loc), ...emitBlock(t.body, 1, path, "body")];
    },
  },
};
