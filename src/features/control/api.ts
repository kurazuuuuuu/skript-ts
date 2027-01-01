import type {
  Expr,
  ItemListExpr,
  NumArg,
  PlayerExpr,
  Stmt,
  TimespanExprInput,
  TopLevel,
} from "../../ast.js";
import type { CondLike, EventBody } from "../../builder.js";
import { bodyOf, toCond, toNumExpr, withLoc } from "../../builder.js";
import { leafCondKinds } from "../../emit.js";
import { not } from "../conditions/api.js";
import type { TimeUnit } from "../time/ast.js";

/** Construct a loop player expression. */
export function loopPlayer(): PlayerExpr {
  return { kind: "loopPlayer" } as PlayerExpr;
}

/** Construct an if statement with optional else branch. A boolean expression is accepted as the condition and lowers to `is true`. */
export function ifElse(cond: CondLike, then: readonly Stmt[], elseBody?: readonly Stmt[]): Stmt {
  const normalized = toCond(cond);
  if (elseBody === undefined) return withLoc({ kind: "if", cond: normalized, then });
  return withLoc({ kind: "if", cond: normalized, then, else: elseBody });
}

/** Construct a when statement (feedback E4): sugar for ifElse(cond, body) — the body runs when the condition holds. A boolean expression is accepted and lowers to `is true`. */
export function when(cond: CondLike, ...body: Stmt[]): Stmt {
  return ifElse(cond, body);
}

/**
 * Construct an unless statement (feedback E4): sugar for
 * ifElse(not(cond), body) — the body runs when the condition does
 * NOT hold. Lowered through not() rather than an if/else with an
 * empty then branch, because empty sections are risky in Skript.
 * A boolean expression is accepted and lowers to `is true` first.
 */
export function unless(cond: CondLike, ...body: Stmt[]): Stmt {
  return ifElse(not(toCond(cond)), body);
}

/**
 * Construct a stopIf statement (feedback E4): sugar for
 * ifElse(cond, [stopTrigger()]) — ends the current trigger at
 * once when the condition holds. A boolean expression is
 * accepted and lowers to `is true`.
 */
export function stopIf(cond: CondLike): Stmt {
  return ifElse(cond, [stopTrigger()]);
}

/** Construct a loop-players statement. */
export function loopPlayers(body: readonly Stmt[]): Stmt {
  return withLoc({ kind: "loopPlayers", body });
}

/** Construct a loop-value expression: the element (or number / player) the enclosing loop is visiting. */
export function loopValue(): Expr {
  return { kind: "loopValue" };
}

/** Construct a loop-index expression: the index of the element the enclosing list loop is visiting. */
export function loopIndex(): Expr {
  return { kind: "loopIndex" };
}

/** The lists whose loops have no loop-index in Skript 2.17.1 (probed): reading it is a parse error there. */
const INDEXLESS_LISTS: ReadonlySet<string> = new Set([
  "itemsIn",
  "movedBlocks",
  "explodedBlocks",
  "brewingResults",
]);

/** Whether a loop body reads loopIndex(), leaving out the loops in it that have an index of their own. */
function readsLoopIndex(node: unknown): boolean {
  if (typeof node !== "object" || node === null) return false;
  if (Array.isArray(node)) return node.some(readsLoopIndex);
  const { kind, body, ...rest } = node as { kind?: unknown; body?: unknown };
  if (kind === "loopIndex") return true;
  return readsLoopIndex(Object.values(rest)) || (kind !== "loopList" && readsLoopIndex(body));
}

/**
 * Construct a loop over a list's entries, exposing loopValue()
 * and loopIndex(). The list may be a list variable (entries are
 * visited as a snapshot) or any list-valued expression (phase
 * 28: draggedSlots()); expression lists are indexed 1-based,
 * except for those of INDEXLESS_LISTS.
 */
export function loopList(over: Expr | ItemListExpr, body: readonly Stmt[]): Stmt {
  const list = over as Expr;
  if (INDEXLESS_LISTS.has(list.kind) && readsLoopIndex(body)) {
    throw new RangeError(
      `loopIndex() is not known in a loop over ${list.kind}(): Skript has no loop-index there`,
    );
  }
  return withLoc({ kind: "loopList", list, body });
}

/** Construct a counted loop: runs the body count times with loopValue() as the 1-based counter. */
export function loopTimes(count: NumArg, body: readonly Stmt[]): Stmt {
  return withLoc({ kind: "loopTimes", count: toNumExpr(count), body });
}

/** Construct a numeric range loop: loopValue() runs from `from` to `to`, step 1, in either direction. */
export function loopRange(from: NumArg, to: NumArg, body: readonly Stmt[]): Stmt {
  return withLoc({ kind: "loopRange", from: toNumExpr(from), to: toNumExpr(to), body });
}

const WHILE_LEAF_KINDS: ReadonlySet<string> = leafCondKinds();

/**
 * Construct a while loop. The condition must be a leaf condition
 * or the negation of one: an if head can lower and/or/not to
 * control flow, but a loop head cannot, and Skript has no textual
 * conjunction form — so composite conditions are rejected here
 * instead of diverging between the two runtimes. A boolean
 * expression is accepted as the condition: it lowers to
 * `equals(expr, true)`, which is a leaf, so it heads a while loop
 * as `<expr> is true` (probed against the real Skript 2.17.1).
 */
export function whileLoop(cond: CondLike, body: readonly Stmt[]): Stmt {
  const normalized = toCond(cond);
  const inner = normalized.kind === "not" ? normalized.cond : normalized;
  if (!WHILE_LEAF_KINDS.has(inner.kind)) {
    throw new RangeError(
      "whileLoop condition must be a leaf condition or not(leaf): " +
        "and/or conditions cannot head a while loop in this subset",
    );
  }
  if (normalized.kind === "not" && inner.kind === "chance") {
    // A loop head cannot swap branches the way an if can, and
    // the original has no negated chance form, so there is no
    // .sk text for this head. Loop on the positive chance and
    // structure the body around it instead.
    throw new RangeError(
      "whileLoop cannot negate a chance condition: " +
        "chance has no negated .sk form — loop on chance(...) itself instead",
    );
  }
  return withLoc({ kind: "while", cond: normalized, body });
}

/** Construct a wait statement: suspend the rest of the trigger for the given duration. */
export function wait(amount: NumArg, unit: TimeUnit): Stmt {
  return withLoc({ kind: "wait", amount: toNumExpr(amount), unit });
}

/**
 * Construct a stop statement (Skript's `stop`): end the current
 * trigger at once. Inside a function the call completes with no
 * value; in an event or command the rest of the body is skipped.
 */
export function stopTrigger(): Stmt {
  return withLoc({ kind: "stop" });
}

/** The context of a periodical trigger: no event values exist there, like a function body. */
export type PeriodicalCtx = Record<never, never>;

const periodicalCtx: PeriodicalCtx = {};

/**
 * Construct a periodical trigger: run the body every `amount`
 * `unit` (`every <amount> <unit>:`). The amount is a number
 * literal — the original rejects expression periods at parse
 * time — and may be fractional. The first firing comes one full
 * period after the script loads, and a reload re-anchors the
 * schedule. The body runs with no event context.
 */
export function every(amount: number, unit: TimeUnit, body: readonly Stmt[]): TopLevel;

export function every(
  amount: number,
  unit: TimeUnit,
  body: (ctx: PeriodicalCtx) => readonly Stmt[],
): TopLevel;

export function every(amount: number, unit: TimeUnit, body: EventBody<PeriodicalCtx>): TopLevel {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    throw new RangeError("periodical amount must be a positive number");
  }
  if (unit !== "ticks" && unit !== "seconds" && unit !== "minutes") {
    throw new RangeError(`invalid periodical unit: ${String(unit)}`);
  }
  return withLoc({ kind: "periodical", amount, unit, body: bodyOf(body, periodicalCtx) });
}

/** Builds the original's `wait <timespan>` statement (phase 23); a variable or an arithmetic result both work. */
export function waitFor(value: TimespanExprInput): Stmt {
  return withLoc({ kind: "waitFor", value });
}
