import type { Emitters } from "../../emit-core.js";
import { emitValue, escapeText } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  cond: {
    hasPermission: (c, negated) =>
      negated
        ? `${emitValue(c.target)} does not have permission "${escapeText(c.permission)}"`
        : `${emitValue(c.target)} has permission "${escapeText(c.permission)}"`,
    isOp: (c, negated) =>
      negated ? `${emitValue(c.target)} is not op` : `${emitValue(c.target)} is op`,
    isOnline: (c, negated) =>
      negated ? `${emitValue(c.target)} is not online` : `${emitValue(c.target)} is online`,
  },
};
