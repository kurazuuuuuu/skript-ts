import type {
  Expr,
  ItemExpr,
  LocalVariableExpr,
  LocationExpr,
  Stmt,
  VariableExpr,
  VarTarget,
} from "../ast.js";
import { writtenArgs } from "../extension.js";
import { whileLoop } from "../features/control/api.js";
import { greaterThan } from "../features/conditions/api.js";
import { dropItem } from "../features/entities/api.js";
import { asItem } from "../features/functions/api.js";
import { amountOf, setItemAmount, withAmount } from "../features/items/api.js";
import { minus } from "../features/math/api.js";
import { item } from "../features/values/api.js";

type Node = Readonly<Record<string, unknown>> & { readonly kind: string };

/** The value and everything inside it that has a kind. */
export function nodesOf(value: unknown): Node[] {
  if (typeof value !== "object" || value === null) return [];
  const inner = Object.values(value).flatMap(nodesOf);
  return "kind" in value ? [value as Node, ...inner] : inner;
}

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

/** The fields of a statement that can only hold a variable. */
type VariableField<S> = {
  [F in keyof S]-?: [NonNullable<S[F]>] extends [never]
    ? never
    : NonNullable<S[F]> extends VarTarget
      ? F
      : never;
}[keyof S];

/**
 * Whether a statement changes the variable in a field. The keys come
 * from the AST: a new statement with such a field does not compile
 * until it is listed here.
 */
type Changes = {
  readonly [S in Stmt as [VariableField<S>] extends [never] ? never : S["kind"]]: {
    readonly [F in VariableField<S>]: boolean;
  };
};

const CHANGES: Changes = {
  addVar: { variable: true },
  createBossBarSection: { target: true },
  deleteVar: { target: true },
  enchantItem: { target: true },
  listAdd: { list: true },
  listRemove: { list: true },
  removeVar: { variable: true },
  setItemAmount: { target: true },
  setItemLore: { target: true },
  setItemName: { target: true },
  setItemTag: { target: true },
  setVar: { variable: true },
  textReplace: { target: true },
};

/** The names of the variables the statements change, as far as they show it: not inside functions they call. */
function changedBy(stmts: readonly Stmt[]): ReadonlySet<string> {
  const names = new Set<string>();
  for (const node of nodesOf(stmts)) {
    const fields = (CHANGES as Readonly<Record<string, Readonly<Record<string, boolean>>>>)[
      node.kind
    ];
    for (const [field, changes] of Object.entries(fields ?? {})) {
      if (changes) names.add((node[field] as VarTarget).name);
    }
    for (const { name } of writtenArgs(node as Parameters<typeof writtenArgs>[0])) names.add(name);
  }
  return names;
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
  const changed = changedBy(before);
  for (const node of nodesOf(given)) {
    const isGlobal = node.kind === "variable" || node.kind === "variableList";
    if (
      (isLocal(node) && !isLocal(node, player)) ||
      (isGlobal && changed.has((node as unknown as VariableExpr).name))
    ) {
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
