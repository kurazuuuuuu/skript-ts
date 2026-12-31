import type { Emitters } from "../../emit-core.js";
import { emitValue } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  cond: {
    equals: (c, negated) =>
      negated
        ? `${emitValue(c.left)} is not ${emitValue(c.right)}`
        : `${emitValue(c.left)} is ${emitValue(c.right)}`,
    notEquals: (c, negated) =>
      negated
        ? `${emitValue(c.left)} is ${emitValue(c.right)}`
        : `${emitValue(c.left)} is not ${emitValue(c.right)}`,
    greaterThan: (c, negated) =>
      negated
        ? `${emitValue(c.left)} is not greater than ${emitValue(c.right)}`
        : `${emitValue(c.left)} is greater than ${emitValue(c.right)}`,
    greaterOrEqual: (c, negated) =>
      negated
        ? `${emitValue(c.left)} is not greater than or equal to ${emitValue(c.right)}`
        : `${emitValue(c.left)} is greater than or equal to ${emitValue(c.right)}`,
    lessThan: (c, negated) =>
      negated
        ? `${emitValue(c.left)} is not less than ${emitValue(c.right)}`
        : `${emitValue(c.left)} is less than ${emitValue(c.right)}`,
    lessOrEqual: (c, negated) =>
      negated
        ? `${emitValue(c.left)} is not less than or equal to ${emitValue(c.right)}`
        : `${emitValue(c.left)} is less than or equal to ${emitValue(c.right)}`,
    and: "logic",
    or: "logic",
    not: "logic",
  },
};
