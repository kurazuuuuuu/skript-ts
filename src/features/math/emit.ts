import type { Emitters } from "../../emit-core.js";
import { emitValue } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    arith: (e) => {
      // Arithmetic is always parenthesized so the emitted tree
      // means the same thing regardless of Skript's own
      // operator precedence; mod is Skript's mod() function
      // (Skript has no infix remainder operator).
      return e.op === "mod"
        ? `mod(${emitValue(e.left)}, ${emitValue(e.right)})`
        : `(${emitValue(e.left)} ${e.op} ${emitValue(e.right)})`;
    },
    randomNumber: (e) => `random number between ${emitValue(e.min)} and ${emitValue(e.max)}`,
    randomInteger: (e) => `random integer between ${emitValue(e.min)} and ${emitValue(e.max)}`,
    math: (e) => {
      // Math functions emit as Skript's built-in function calls,
      // the same shape as mod() above: floor(2.5), round(2.675, 2),
      // min(1, 2, 3). A function call binds tightly, so no
      // parentheses are needed around it as an operand.
      return `${e.fn}(${e.args.map((arg) => emitValue(arg)).join(", ")})`;
    },
  },
  cond: {
    chance: (c, negated) => {
      // The original has no negated chance form (probed: a
      // general `not` is rejected, and there is no "does not"
      // pattern), so a negation here can only come from a
      // not(...) if WITHOUT an else branch or a negated while
      // head — both are rejected by the builders / lowering
      // before this point for API-built scripts. Throw rather
      // than emit text the original cannot parse.
      if (negated) {
        throw new Error(
          "Unhandled Cond in emitCond: 'chance' has no negated .sk form; " +
            "give the if an else branch so not(chance(...)) can swap branches",
        );
      }
      return `chance of ${emitValue(c.value)}`;
    },
  },
};
