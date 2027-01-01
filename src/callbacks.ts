import type { Stmt } from "./ast.js";

// For the libraries that take statements from a callback and put them
// into a function of the script (src/quest/, src/boss/).

export type Node = Readonly<Record<string, unknown>> & { readonly kind: string };

/** The value and everything inside it that has a kind. */
export function nodesOf(value: unknown): Node[] {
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
