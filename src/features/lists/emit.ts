import type { Emitters } from "../../emit-core.js";
import { emitValue, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    variableList: (e) => `{${e.name}::*}`,
    listSize: (e) => `size of ${emitValue(e.list)}`,
    sortedList: (e) => `sorted ${emitValue(e.list)}`,
    localVariableList: (e) => `{_${e.name}::*}`,
  },
  stmt: {
    listAdd: (s, prefix, path) => [
      own(`${prefix}add ${emitValue(s.value)} to ${emitValue(s.list)}`, path, s.loc),
    ],
    listRemove: (s, prefix, path) => [
      own(`${prefix}remove ${emitValue(s.value)} from ${emitValue(s.list)}`, path, s.loc),
    ],
  },
};
