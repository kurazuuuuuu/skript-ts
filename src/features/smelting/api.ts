import type { EventFilter, ItemExpr, Stmt, TopLevel } from "../../ast.js";
import type { Value } from "../../builder.js";
import {
  eventWithFilter,
  requireFilterKeys,
  requirePriority,
  requireTypeNames,
  toExpr,
  withLoc,
} from "../../builder.js";
import type { ItemEventFilter } from "../item-events/api.js";

// ---------------------------------------------------------------------------
// Smelt and move events (ext-events U1/U2), plus the engine-only
// area events (U3). Smelt and move are core language: both
// headers were probed against the real Skript 2.17.1.
//
// - smelt (FurnaceSmeltEvent): `on smelt [of <item types>]`.
//   The filter matches the SOURCE item in the furnace's input
//   slot (probed live: "of raw iron" fired for raw iron, "of
//   iron ingot" did not). eventBlock() is the furnace block and
//   eventItem() the furnace block in item form (the original's
//   generic event-item there); the RESULT is the dedicated
//   smeltedItem() expression, rewritable with setSmeltedItem().
//   There is no player. Cancellable — a cancelled smelt leaves
//   the source in the input slot and produces no result.
// - move (PlayerMoveEvent): `on player move:` (the original's
//   pattern is `%entity type% (move|walk|step)`; the subset
//   ships the player form). It fires on every POSITION change
//   (sub-block, per movement packet — probed live with a bot),
//   never for look-only changes. eventLocation() is the
//   destination, pastEventLocation() the origin. Cancellable.
// - area enter/leave are ENGINE-ONLY (the original's region
//   events require a regions plugin): defineArea() declares a
//   named cuboid, and the engine fires the events when a
//   player's block position crosses its boundary.
// ---------------------------------------------------------------------------

/** Construct an on-smelt event: a furnace (or blast furnace / smoker) smelts an item. The optional filter restricts it to the named SOURCE item types ("on smelt of raw iron"). smeltedItem() is the result; the event is cancellable. */
export function onSmelt(body: readonly Stmt[], filter?: ItemEventFilter): TopLevel {
  requireFilterKeys(filter, ["item", "priority"], "onSmelt");
  const f: EventFilter = {};
  if (filter?.item !== undefined) f.ofTypes = requireTypeNames(filter.item, "item");
  return withLoc(eventWithFilter("smelt", body, f, requirePriority(filter?.priority, "onSmelt")));
}

/** Construct a smelted-item expression: the result item of a smelt event; no value outside one. */
export function smeltedItem(): ItemExpr {
  return { kind: "smeltedItem" } as ItemExpr;
}

/** Construct a set-smelted-item statement: rewrite the result of the smelt event being handled (`set the smelted item to <item>`). */
export function setSmeltedItem(itemValue: Value): Stmt {
  return withLoc({ kind: "setSmeltedItem", item: toExpr(itemValue) });
}
