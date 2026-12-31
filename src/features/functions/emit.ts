import type { Emitters } from "../../emit-core.js";
import { emitBlock, emitValue, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    functionCall: (e) => `${e.name}(${e.args.map((a) => emitValue(a)).join(", ")})`,
  },
  stmt: {
    return: (s, prefix, path) => [own(`${prefix}return ${emitValue(s.value)}`, path, s.loc)],
    callStmt: (s, prefix, path) => [
      own(`${prefix}${s.name}(${s.args.map((a) => emitValue(a)).join(", ")})`, path, s.loc),
    ],
  },
  top: {
    function: (t, path) => {
      const params = t.params
        .map((p) =>
          p.default === undefined
            ? `${p.name}: ${p.type}`
            : `${p.name}: ${p.type} = ${emitValue(p.default)}`,
        )
        .join(", ");
      const ret = t.returnType === null ? "" : ` :: ${t.returnType}`;
      const header = `function ${t.name}(${params})${ret}:`;
      return [own(header, path, t.loc), ...emitBlock(t.body, 1, path, "body")];
    },
  },
};
