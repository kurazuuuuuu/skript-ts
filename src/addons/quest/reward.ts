import type { Expr, ItemExpr, LocalVariableExpr, LocationExpr, Stmt } from "../../index.js";
import {
  amountOf,
  asItem,
  changedVariables,
  dropItem,
  greaterThan,
  item,
  minus,
  setItemAmount,
  whileLoop,
  withAmount,
} from "../../index.js";

const isLocal = (value: unknown, name?: string): boolean => {
  const { kind, name: actual } = value as { kind?: unknown; name?: unknown };
  return kind === "localVariable" && (name === undefined || actual === name);
};

/** The item a statement of the reward gives to the player in this local variable, or null for any other statement. */
export function givenItem(stmt: Stmt, player: string): ItemExpr | null {
  if ((stmt.kind !== "give" && stmt.kind !== "giveItem") || !isLocal(stmt.target, player)) {
    return null;
  }
  return stmt.kind === "give"
    ? withAmount(item(stmt.itemName), stmt.amount)
    : (stmt.item as ItemExpr);
}

/** The variables inside an expression. */
function variablesIn(value: unknown): { kind: string; name: string }[] {
  if (typeof value !== "object" || value === null) return [];
  const { kind, name } = value as { kind?: unknown; name?: unknown };
  const own = kind === "localVariable" || kind === "variable" || kind === "variableList";
  const inner = Object.values(value).flatMap(variablesIn);
  return own ? [{ kind, name: name as string }, ...inner] : inner;
}

/**
 * Check what can be known about an item when the script is built.
 *
 * The items are worked out before the reward runs, so one that the
 * statements before it make is not there yet: from a local variable,
 * which only they can set, or from a global one they change.
 */
export function requireReadyItem(
  id: string,
  given: ItemExpr,
  before: readonly Stmt[],
  player: string,
): void {
  const fail = (message: string): never => {
    throw new RangeError(`quest "${id}": an item of the reward ${message}`);
  };
  const changed = changedVariables(before);
  for (const used of variablesIn(given)) {
    const notReady = used.kind === "localVariable" ? used.name !== player : changed.has(used.name);
    if (notReady) {
      fail(
        "cannot come from a variable the reward sets; " +
          "build it in place, for example with withName()",
      );
    }
  }
  const amount = amountIn(given);
  if (amount !== null && (!Number.isSafeInteger(amount) || amount < 1)) {
    fail(`must be a whole number of at least 1, not ${amount}`);
  }
  const base = baseOf(given);
  if (base.kind === "string" || base.kind === "number" || base.kind === "boolean") {
    fail(`is not an item but ${JSON.stringify(base.value)}`);
  }
  if (base.kind === "item" && /^(minecraft:)?((cave|void)[ _])?air$/i.test(base.name.trim())) {
    fail("cannot be air");
  }
}

/** The item inside withName(), withAmount() and the like. */
function baseOf(given: Expr): Expr {
  return "base" in given ? baseOf(given.base) : given;
}

/** How many items it is, or null when only the server can tell. */
export function amountIn(given: Expr): number | null {
  if (given.kind === "itemWithAmount") {
    return given.amount.kind === "number" ? given.amount.value : null;
  }
  if ("base" in given) return amountIn(given.base);
  return given.kind === "item" ? 1 : null;
}

/** A dropped item is saved with its chunk only up to 99 pieces, in both runtimes; 64 is a full stack. */
const STACK = 64;

/** Drop the item in a local variable so that none of it is lost when the chunk is unloaded. */
export function dropInStacks(
  local: LocalVariableExpr,
  amount: number | null,
  at: LocationExpr,
): Stmt[] {
  const last = dropItem(asItem(local), at);
  if (amount !== null && amount <= STACK) return [last];
  return [
    whileLoop(greaterThan(amountOf(local), STACK), [
      dropItem(withAmount(asItem(local), STACK), at),
      setItemAmount(local, minus(amountOf(local), STACK)),
    ]),
    last,
  ];
}
