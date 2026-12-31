import type { Expr, Stmt } from "../../ast.js";
import type { Value } from "../../builder.js";
import { toExpr, withLoc } from "../../builder.js";

/** Construct a send statement. The message may be any expression; text expressions emit as quoted strings. */
export function send(target: Expr, message: Value): Stmt {
  return withLoc({ kind: "send", target, message: toExpr(message) });
}

/** Construct a broadcast statement. The message may be any expression; text expressions emit as quoted strings. */
export function broadcast(message: Value): Stmt {
  return withLoc({ kind: "broadcast", message: toExpr(message) });
}
