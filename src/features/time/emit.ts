import type { Emitters } from "../../emit-core.js";
import { emitValue } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

/** A literal timespan in the original's text form (`5 seconds`, `100 ticks`); fractional amounts print plainly (probed: `2.5 seconds` parses and lands on 50 ticks). */
function emitTimespan(t: { amount: number; unit: string }): string {
  return `${String(t.amount)} ${t.unit}`;
}

export const emitters: Emitters<Nodes> = {
  expr: {
    timespan: (e) => emitTimespan(e),
    now: () => "now",
    unixTimestamp: (e) => `unix timestamp of ${emitValue(e.date)}`,
    dateFromUnix: (e) => `unix date of ${emitValue(e.seconds)}`,
    difference: (e) => `difference between ${emitValue(e.left)} and ${emitValue(e.right)}`,
  },
};
