import type { BlockExpr, Cond, EntityExpr, Expr, ItemExpr, LocationExpr, Stmt } from "../../ast.js";
import { withLoc } from "../../builder.js";

/**
 * Construct an event-cancelled condition: true when the event
 * being handled has been flagged cancelled. Skript's form is
 * `event is cancelled` (the native negation `event is not
 * cancelled` is used for not(...) and while heads). Probed
 * against the real Skript 2.17.1: a priority slot only begins
 * while the event is not cancelled (see the priority notes on
 * the event builders), so the condition reads false on entry,
 * unless an earlier handler of the same slot has cancelled the
 * event. It becomes true after the handler itself calls
 * cancelEvent() — and false again after uncancelEvent(). In
 * an event that cannot be cancelled (respawn, bed leave) it
 * always reads false; outside an event (a command, a function
 * body) the engine reads false too.
 */
export function eventCancelled(): Cond {
  return { kind: "eventCancelled" };
}

/** Construct an event-entity expression: the entity an entity pickup / drop is about; in fishing events, the caught entity (or the caught Item entity for a fish); what explodes, or changes a block, in onExplode, onEntityChangeBlock and onBlockChange. */
export function eventEntity(): EntityExpr {
  return { kind: "eventEntity" } as EntityExpr;
}

/** Construct an event-location expression: the destination location of a move (or area enter/leave) event, with yaw/pitch, or the center of an explosion (onExplode); no value outside those events. */
export function eventLocation(): LocationExpr {
  return { kind: "eventLocation" } as LocationExpr;
}

/** Construct an event-block expression: the block of a block break / place / click event (no value for air clicks) or of the other block events: the piston, the plate, the brewing stand, the block that burns or changes, ... */
export function eventBlock(): BlockExpr {
  return { kind: "eventBlock" } as BlockExpr;
}

/** Construct an event-item expression: the item a click / place event involves (hand / placed item); in break events, the broken block in item form. */
export function eventItem(): ItemExpr {
  return { kind: "eventItem" } as ItemExpr;
}

/** Construct a type-of expression: the Skript type name of the value ("grass block", "player", ...), or no value. */
export function typeOf(target: Expr): Expr {
  return { kind: "typeOf", target };
}

/** Construct a cancel-event statement: cancel the event the current trigger is handling. */
export function cancelEvent(): Stmt {
  return withLoc({ kind: "cancelEvent" });
}

/** Construct an uncancel-event statement: undo a cancellation of the event being handled. */
export function uncancelEvent(): Stmt {
  return withLoc({ kind: "uncancelEvent" });
}
