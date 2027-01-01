import type { Emitters } from "../../emit-core.js";
import { emitStringParts, emitValue, escapeText } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    player: () => "player",
    eventPlayer: () => "event-player",
    argument: (e) => `arg-${e.index}`,
    string: (e) => `"${escapeText(e.value)}"`,
    number: (e) => String(e.value),
    boolean: (e) => (e.value ? "true" : "false"),
    item: (e) => e.name,
    format: (e) => `"${emitStringParts(e.parts)}"`,
    // Always parenthesized: `otherwise` binds looser than
    // Skript's arithmetic (probed on 2.17.1), so a bare operand
    // would swallow the operator that follows it.
    otherwise: (e) => `(${emitValue(e.value)} otherwise ${emitValue(e.fallback)})`,
  },
};
