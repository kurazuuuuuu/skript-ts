import type { NumArg, PlayerExprInput, Stmt } from "../../ast.js";
import type { Value } from "../../builder.js";
import { toExpr, toNumExpr, withLoc } from "../../builder.js";

// ---------------------------------------------------------------------------
// The player list (Tab): header and footer, the name in the list and
// its order (ENGINE-ONLY).
// docs/reference/tab-list.md has the details, measured on Paper
// 1.21.11 through the packets a client receives.
// ---------------------------------------------------------------------------

/** What setTabList can set: the text above and below the list. A side left out keeps what it shows now; an empty text clears that side. */
export interface TabListOptions {
  header?: Value;
  footer?: Value;
}

/**
 * Construct a set-tab-list statement (engine-only): show the given
 * header and/or footer above and below the target player's list.
 * A side left out is unchanged; an empty text clears that side.
 * All texts go through the same showing path as send and
 * setSidebar, so fmt(), <#RRGGBB> tags and § codes work alike, and
 * a new line is "\n" in the text (or <newline> in a text written
 * out where it is shown). A target that is no player, or a given
 * side with no value, changes nothing; the statements after it
 * still run.
 */
export function setTabList(target: PlayerExprInput, options: TabListOptions): Stmt {
  return withLoc({
    kind: "setTabList",
    target,
    ...(options.header !== undefined ? { header: toExpr(options.header) } : {}),
    ...(options.footer !== undefined ? { footer: toExpr(options.footer) } : {}),
  });
}

/**
 * Construct a set-tab-name statement (engine-only): the name the
 * target player shows in the list (Tab). The name over their head
 * and in chat are not changed. A target that is no player, or a
 * name with no value, changes nothing.
 */
export function setTabName(target: PlayerExprInput, name: Value): Stmt {
  return withLoc({ kind: "setTabName", target, name: toExpr(name) });
}

/**
 * Construct a reset-tab-name statement (engine-only): the target
 * player's name in the list goes back to their player name.
 * A target that is no player changes nothing.
 */
export function resetTabName(target: PlayerExprInput): Stmt {
  return withLoc({ kind: "resetTabName", target });
}

/**
 * Construct a set-tab-order statement (engine-only): the relative
 * order the target player is shown at in the list; a larger
 * number is shown above a smaller one, and 0 is the order a
 * player joins with. The number is rounded (1.5 becomes 2). A
 * number below zero once rounded (Paper refuses a negative
 * order), outside the int range, or not finite, a target that
 * is no player, and a value that is no number change nothing.
 */
export function setTabOrder(target: PlayerExprInput, order: NumArg): Stmt {
  return withLoc({ kind: "setTabOrder", target, order: toNumExpr(order) });
}
