import type { Expr, SourceLoc } from "../../ast.js";

export type AreasEvent = "move" | "areaEnter" | "areaLeave";

export type AreasExpr =
  | { kind: "pastEventLocation" }
  // The name of the area an area enter/leave event is about
  // (ext-events U3, engine-only: the original's region events
  // need a regions plugin the subset does not carry).
  | { kind: "areaName" };

export type AreasCond =
  // Whether a location (or where an entity or block is) lies in the
  // areas of that name right now. Engine-only, like the areas.
  { kind: "inArea"; target: Expr; name: Expr };

export type AreasTopLevel =
  // A named cuboid area definition (ext-events U3, engine-only):
  // the two corner expressions are evaluated once when the
  // engine loads the program, and the engine tracks players'
  // block positions against every defined area, firing the
  // areaEnter / areaLeave events on transitions. There is no
  // .sk form (the original's region events require a regions
  // plugin), so a script containing one deploys IR-only.
  { kind: "defineArea"; name: string; corner1: Expr; corner2: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: AreasEvent;
  expr: AreasExpr;
  cond: AreasCond;
  stmt: never;
  top: AreasTopLevel;
}
