import type { Expr, SourceLoc } from "../../ast.js";

export type EventValuesExpr =
  // Core-language gameplay event values (phase 14): the block an
  // event is about (break / place / click on a block; no value for
  // clicks into air), the item an event involves (the item in hand
  // for click, the item being placed for place, the broken block
  // in item form for break), the
  // attacker of a damage event (no value unless an entity caused
  // the damage), the damage amount (current — it reflects earlier
  // setDamage writes in the same handler), and the damage cause
  // as a text ("entity attack", "fall", ...). typeOf yields the
  // Skript type name of any value ("grass block", "dirt",
  // "player", "number", ...), or no value for a missing value.
  | { kind: "eventBlock" }
  | { kind: "eventItem" }
  | { kind: "typeOf"; target: Expr }
  // Core-language generalized event values (phase 22). All
  // semantics were probed against the real Skript 2.17.1 in the
  // sandbox (see the development log for the probe rounds):
  //
  // - eventEntity is Skript's generic event-entity: the entity
  //   an entity pickup / entity drop is about (the picker /
  //   dropper), the caught entity of an entity-hooked fishing
  //   event, and the caught Item entity of a fish-caught event
  //   (whose type name is "dropped item"). Death has NO
  //   event-entity in the original (a parse error there) — use
  //   victim() — and neither does damage.
  // - hookedEntity is the entity a fishing hook caught, inside
  //   entity-hooked events; the engine reads it from the same
  //   slot as eventEntity.
  // - fishingHook is the hook (bobber) entity of a fishing
  //   event; its type name is "fish hook".
  // - eventFishingState is the fishing event's state value,
  //   printed as its Skript name ("fishing line cast", "lured",
  //   "bite", "fish caught", "entity caught", "bobber in
  //   ground", "fish escape", "reel in"). fishingState is a
  //   state literal (emitted BARE, like weatherType / gameModeType):
  //   the value eventFishingState compares against.
  // - droppedItemEntity is the Item entity of an entity drop
  //   or a fish catch (`event-dropped item`); itemOfEntity
  //   reads the item stack an Item entity carries (`item of
  //   %entity%` — how a script learns WHAT was caught or
  //   dropped; there is no event-item in fishing events).
  | { kind: "eventEntity" }
  // Event locations (ext-events U2): `event-location` is the
  // destination of a move event (a location with yaw/pitch) and
  // `past event-location` its origin; both were probed against
  // the real Skript 2.17.1 in an `on player move:` handler. The
  // engine packs the same two values for move and for the
  // engine-only area enter/leave events; anywhere else they
  // have no value.
  | { kind: "eventLocation" };

export type EventValuesCond =
  // Event cancellation state (cancellation / priority work,
  // 2026-11-13): `event is cancelled` — a leaf condition with
  // the native negated form `event is not cancelled`. Probed
  // against the real Skript 2.17.1: both forms parse (also as
  // `the event is cancelled`), including inside events that are
  // not cancellable (there the state simply reads false). In a
  // context with no event at all (a command, a function) the
  // engine reads false; Skript has no event there to ask about.
  { kind: "eventCancelled" };

export type EventValuesStmt =
  // Core-language event control (phase 14). cancelEvent /
  // uncancelEvent map to Skript's `cancel event` / `uncancel
  // event`: they flag the Bukkit event the current trigger is
  // handling (block break/place, clicks, damage, ...) as cancelled
  // or not; outside a cancellable event they do nothing. setDamage
  // rewrites the amount of the damage event being handled (damage
  // is a settable expression in Skript, not a variable, so it gets
  // its own statement kind); anywhere else it does nothing.
  { kind: "cancelEvent"; loc?: SourceLoc } | { kind: "uncancelEvent"; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: EventValuesExpr;
  cond: EventValuesCond;
  stmt: EventValuesStmt;
  top: never;
}
