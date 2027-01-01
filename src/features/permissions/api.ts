import type { Cond, Expr } from "../../ast.js";

/** Construct a has-permission condition. */
export function hasPermission(target: Expr, permission: string): Cond {
  return { kind: "hasPermission", target, permission };
}

/** Construct an is-op condition; it also works for a player who is offline. */
export function isOp(target: Expr): Cond {
  return { kind: "isOp", target };
}

/**
 * Construct an is-online condition: true while the player is on the server.
 * For a value with no player (an unset variable, the console) it is false,
 * as with Skript's `is online` — so it fits after a `wait` or `loadChunk()`,
 * to ask whether the player is still there.
 */
export function isOnline(target: Expr): Cond {
  return { kind: "isOnline", target };
}
