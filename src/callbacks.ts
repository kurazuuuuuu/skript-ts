import type { Stmt, VarTarget } from "./ast.js";
import { writtenArgs } from "./extension.js";

// For the libraries that take statements from a callback and put them
// into a function of the script, such as the addons (src/addons/).

type Node = Readonly<Record<string, unknown>> & { readonly kind: string };

/** The value and everything inside it that has a kind. */
function nodesOf(value: unknown): Node[] {
  if (typeof value !== "object" || value === null) return [];
  const inner = Object.values(value).flatMap(nodesOf);
  return "kind" in value ? [value as Node, ...inner] : inner;
}

/** The callbacks run in functions, where Skript rejects `player` and the engine has no value for it. */
export function requireOwnPlayer(what: string, body: readonly Stmt[]): readonly Stmt[] {
  for (const { kind } of nodesOf(body)) {
    if (kind === "player" || kind === "eventPlayer") {
      throw new RangeError(`${what} must use the player it is given, not ${kind}()`);
    }
  }
  return body;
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
  setItemModel: { target: true },
  setItemName: { target: true },
  setItemTag: { target: true },
  setVar: { variable: true },
  textReplace: { target: true },
};

/** The names of the variables the statements change, as far as they show it: not inside functions they call. */
export function changedVariables(stmts: readonly Stmt[]): ReadonlySet<string> {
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
