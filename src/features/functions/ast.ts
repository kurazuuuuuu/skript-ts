import type { Expr, SourceLoc, Stmt } from "../../ast.js";

/**
 * A Skript type name for function parameters and return types
 * (phase 13). The plural forms ("numbers", "objects", ...) take /
 * return lists of the singular type; "object" accepts any single
 * value and "objects" any list.
 */
export type FunctionTypeName =
  | "number"
  | "numbers"
  | "text"
  | "texts"
  | "boolean"
  | "booleans"
  | "player"
  | "players"
  | "location"
  | "locations"
  | "object"
  | "objects"
  // Gameplay value types (phase 14): a block, an item, an entity.
  // Singular only — the plural forms are not part of this slice.
  // All three parse as Skript declaration types (probed against
  // the real Skript 2.17.1); the engine matches them against its
  // Block / ItemStack / Entity values.
  | "block"
  | "item"
  | "entity"
  // Both "timespan" and "timespans" parse as Skript declaration types
  // (probed); the engine matches them against its timespan values.
  | "timespan"
  | "timespans"
  // Both "date" and "dates" parse as Skript declaration types
  // (probed, feedback C3); the engine matches them against its
  // date values.
  | "date"
  | "dates";

/**
 * One declared parameter of a custom function. The parameter is a
 * local variable of the function's frame, named after the
 * parameter; `default` is an expression evaluated at call time
 * (before any parameter is bound — defaults can see globals, not
 * the arguments) and used only when the argument is omitted.
 *
 * The type parameter carries the declared type as a literal (the
 * `param()` builder in api.ts infers it) so typed function handles
 * (`defineFn`) can map each parameter to the argument kind it
 * accepts. It defaults to the full FunctionTypeName union, which
 * is how all pre-existing code sees this interface.
 */
export interface FunctionParam<T extends FunctionTypeName = FunctionTypeName> {
  name: string;
  type: T;
  default?: Expr;
}

export type FunctionsExpr =
  // Core-language function call (phase 13): invoke a function made
  // with defineFunction and use its return value. Skript resolves
  // calls by signature at parse time; the engine resolves by the
  // runtime types of the argument values (see README).
  { kind: "functionCall"; name: string; args: readonly Expr[] };

export type FunctionsStmt =
  // Core-language function statements (phase 13). return carries a
  // value (Skript has no bare return — that is a parse error there;
  // a value function that never returns yields no value) and exits
  // the function immediately, from inside loops too. stop emits
  // Skript's `stop`: it ends the current trigger — in a function,
  // the call completes with no value; anywhere else, the rest of
  // the trigger is skipped. callStmt invokes a function for its
  // effects and discards any return value.
  | { kind: "return"; value: Expr; loc?: SourceLoc }
  | { kind: "callStmt"; name: string; args: readonly Expr[]; loc?: SourceLoc };

export type FunctionsTopLevel =
  // A custom function (phase 13). `returnType` is null for a void
  // function (no `:: type` in the .sk form). Functions are global:
  // they can be called from any script, before or after their
  // definition in file order (verified against the real Skript).
  | {
      kind: "function";
      name: string;
      params: readonly FunctionParam[];
      returnType: FunctionTypeName | null;
      body: readonly Stmt[];
      loc?: SourceLoc;
    };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: FunctionsExpr;
  cond: never;
  stmt: FunctionsStmt;
  top: FunctionsTopLevel;
}
