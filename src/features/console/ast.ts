import type { Expr, SourceLoc } from "../../ast.js";

export type ConsoleStmt =
  // Console command execution (ext-console U1): core language.
  // Emits `execute console command <text>`; the engine dispatches
  // the rendered text as the server console sender (full console
  // permissions). A missing / empty command is a no-op. This is a
  // last-resort escape hatch — see docs/reference.md.
  { kind: "executeConsoleCommand"; command: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: never;
  cond: never;
  stmt: ConsoleStmt;
  top: never;
}
