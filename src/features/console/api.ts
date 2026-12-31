import type { Stmt } from "../../ast.js";
import type { Value } from "../../builder.js";
import { toExpr, withLoc } from "../../builder.js";

/**
 * Construct a console-command statement (core): run a command as
 * the server console (`execute console command <text>`). The
 * command runs with full console permissions and its feedback
 * goes to the console, not to any player — this is the subset's
 * last-resort escape hatch, so prefer a dedicated builder where
 * one exists. A leading `/` is accepted (the original's own
 * examples write `"/stop"`); the engine strips one leading slash
 * before dispatching, matching that form. A missing or empty
 * command is a no-op in both runtimes.
 */
export function executeConsoleCommand(command: Value): Stmt {
  return withLoc({ kind: "executeConsoleCommand", command: toExpr(command) });
}
