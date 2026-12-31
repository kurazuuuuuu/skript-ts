import type { Emitters } from "../../emit-core.js";
import { emitValue, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    eventBlock: () => "event-block",
    eventItem: () => "event-item",
    typeOf: (e) => {
      // Parenthesize an arithmetic operand so the emitted
      // text groups the operation, not the type-of.
      return e.target.kind === "arith"
        ? `type of (${emitValue(e.target)})`
        : `type of ${emitValue(e.target)}`;
    },
    eventEntity: () => "event-entity",
    eventLocation: () => "event-location",
  },
  cond: {
    eventCancelled: (_c, negated) => (negated ? "event is not cancelled" : "event is cancelled"),
  },
  stmt: {
    cancelEvent: (s, prefix, path) => [own(`${prefix}cancel event`, path, s.loc)],
    uncancelEvent: (s, prefix, path) => [own(`${prefix}uncancel event`, path, s.loc)],
  },
};
