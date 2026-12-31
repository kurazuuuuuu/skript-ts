import type {
  BlockExprInput,
  Cond,
  EntityExprInput,
  LocationExpr,
  LocationExprInput,
  Stmt,
  TextExpr,
  TextExprInput,
  TopLevel,
} from "../../ast.js";
import type { EventOptions } from "../../builder.js";
import { plainEvent, toExpr, withLoc } from "../../builder.js";

/** Construct an on-move event: a player changes position (any amount, not just whole blocks; look-only changes do not fire it). eventLocation() is the destination and pastEventLocation() the origin; the event is cancellable. */
export function onMove(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("move", body, options, "onMove"));
}

/** Construct an area-enter event: a player is in a defineArea() cuboid and was not before, however they got there (walking, a teleport, joining, respawning, a vehicle). areaName() is the area's name. ENGINE-ONLY: scripts using it deploy IR-only. */
export function onAreaEnter(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("areaEnter", body, options, "onAreaEnter"));
}

/** Construct an area-leave event: a player is no longer in a defineArea() cuboid, or leaves the server from inside it. Every enter is followed by one leave. areaName() is the area's name. ENGINE-ONLY: scripts using it deploy IR-only. */
export function onAreaLeave(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("areaLeave", body, options, "onAreaLeave"));
}

/** Define a named cuboid area from two corner locations (any pair of opposite corners). The corners are evaluated once when the engine loads the program; definitions are not persisted — the script is the source of truth. Cuboids with the same name are one area. ENGINE-ONLY. */
export function defineArea(
  name: string,
  corner1: LocationExprInput,
  corner2: LocationExprInput,
): TopLevel {
  if (typeof name !== "string" || name.trim() === "") {
    throw new RangeError("defineArea requires a non-empty area name");
  }
  return withLoc({ kind: "defineArea", name, corner1, corner2 });
}

/** Construct an in-area condition: whether an entity, a block or a location is in the defineArea() area of that name right now (false for a name that no area has). ENGINE-ONLY. */
export function isInArea(
  target: EntityExprInput | BlockExprInput | LocationExprInput,
  name: string | TextExprInput,
): Cond {
  return { kind: "inArea", target, name: toExpr(name) };
}

/** Construct a past-event-location expression: the location a move (or area enter/leave) event started from; no value outside those events, and none when the engine did not follow the player before (they have just joined, or a reload brought the first area). */
export function pastEventLocation(): LocationExpr {
  return { kind: "pastEventLocation" } as LocationExpr;
}

/** Construct an area-name expression: the name of the area an area enter/leave event is about; no value outside those events. */
export function areaName(): TextExpr {
  return { kind: "areaName" } as TextExpr;
}
