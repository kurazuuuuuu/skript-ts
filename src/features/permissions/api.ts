import type { Cond, Expr } from "../../ast.js";

/** Construct a has-permission condition. */
export function hasPermission(target: Expr, permission: string): Cond {
  return { kind: "hasPermission", target, permission };
}

/** Construct an is-op condition; it also works for a player who is offline. */
export function isOp(target: Expr): Cond {
  return { kind: "isOp", target };
}
