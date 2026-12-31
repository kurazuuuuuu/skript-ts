import type { LocationExpr, LocationExprInput, Stmt, TextExpr, TopLevel } from "../../ast.js";
import type { EventOptions } from "../../builder.js";
import { plainEvent, withLoc } from "../../builder.js";

/** Construct an on-move event: a player changes position (any amount, not just whole blocks; look-only changes do not fire it). eventLocation() is the destination and pastEventLocation() the origin; the event is cancellable. */
export function onMove(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("move", body, options, "onMove"));
}

/** Construct an area-enter event: a player's block position crosses into a defineArea() cuboid. areaName() is the area's name. ENGINE-ONLY: scripts using it deploy IR-only. */
export function onAreaEnter(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("areaEnter", body, options, "onAreaEnter"));
}

/** Construct an area-leave event: a player's block position crosses out of a defineArea() cuboid. areaName() is the area's name. ENGINE-ONLY: scripts using it deploy IR-only. */
export function onAreaLeave(body: readonly Stmt[], options?: EventOptions): TopLevel {
  return withLoc(plainEvent("areaLeave", body, options, "onAreaLeave"));
}

/** Define a named cuboid area from two corner locations (any pair of opposite corners). The corners are evaluated once when the engine loads the program; definitions are not persisted — the script is the source of truth. ENGINE-ONLY. */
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

/** Construct a past-event-location expression: the location a move (or area enter/leave) event started from; no value outside those events. */
export function pastEventLocation(): LocationExpr {
  return { kind: "pastEventLocation" } as LocationExpr;
}

/** Construct an area-name expression: the name of the area an area enter/leave event is about; no value outside those events. */
export function areaName(): TextExpr {
  return { kind: "areaName" } as TextExpr;
}
