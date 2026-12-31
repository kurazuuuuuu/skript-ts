import type { EventPriority, ExtArgs, SourceLoc, Stmt } from "../../ast.js";

export type ExtensionsExpr =
  // Extension expression (defineExtension, see src/extension.ts):
  // `id` is "<namespace>:<name>"; the .sk form, if any, comes from
  // the extension definition, and the engine dispatches it to the
  // handler registered for the id.
  { kind: "extExpr"; id: string; args: ExtArgs };

export type ExtensionsCond =
  // Extension condition (defineExtension, see src/extension.ts).
  { kind: "extCond"; id: string; args: ExtArgs };

export type ExtensionsStmt =
  // Extension statement (defineExtension, see src/extension.ts).
  { kind: "extStmt"; id: string; args: ExtArgs; loc?: SourceLoc };

export type ExtensionsTopLevel =
  // Extension event handler (defineExtension, see src/extension.ts):
  // the engine fires the body when the extension's handler for
  // `id` reports the event. `priority` follows the core events.
  | {
      kind: "extEvent";
      id: string;
      args: ExtArgs;
      body: readonly Stmt[];
      priority?: EventPriority;
      loc?: SourceLoc;
    };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: ExtensionsExpr;
  cond: ExtensionsCond;
  stmt: ExtensionsStmt;
  top: ExtensionsTopLevel;
}
