import type { Expr, SourceLoc } from "../../ast.js";

/**
 * A fishing state name (phase 22): the eight states of Skript's
 * fishing-state type, in their printed form — what
 * eventFishingState() reads and what the fishingState() literal
 * compares against. Each is also the state a fishing sub-event
 * fires on (see the fishing builders in api.ts).
 */
export type FishingStateName =
  | "fishing line cast"
  | "lured"
  | "bite"
  | "fish caught"
  | "entity caught"
  | "bobber in ground"
  | "fish escape"
  | "reel in";

export type FishingEvent =
  | "fishCast"
  | "fishApproach"
  | "fishBite"
  | "fishCaught"
  | "entityHooked"
  | "hookInGround"
  | "fishEscape"
  | "fishReelIn"
  | "fishingStateChange";

export type FishingExpr =
  | { kind: "hookedEntity" }
  | { kind: "fishingHook" }
  | { kind: "eventFishingState" }
  | { kind: "fishingState"; name: FishingStateName }
  | { kind: "fishingWaitTime"; bound: "min" | "max" }
  | { kind: "fishingBiteTime" }
  | { kind: "fishingApproachAngle"; bound: "min" | "max" };

export type FishingStmt =
  | { kind: "setFishingWaitTime"; bound: "min" | "max"; value: Expr; loc?: SourceLoc }
  | { kind: "setFishingBiteTime"; value: Expr; loc?: SourceLoc }
  | { kind: "setFishingApproachAngle"; bound: "min" | "max"; value: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: FishingEvent;
  expr: FishingExpr;
  cond: never;
  stmt: FishingStmt;
  top: never;
}
