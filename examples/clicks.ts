import type { Script } from "../src/index.js";
import {
  cancelEvent,
  clickedEntity,
  equals,
  eventBlock,
  eventItem,
  fmt,
  hasEntityTag,
  item,
  onRightClick,
  player,
  script,
  send,
  typeOf,
  when,
} from "../src/index.js";

// Right-click protection, core language: nobody may use an item on a
// dark oak log or on an armor stand tagged "protected". A click is one event for the script, whichever hand
// it came from, and cancelling it stops both hands: an axe in the
// off hand does not strip a protected log.
export const clicksScript: Script = script(
  onRightClick([send(player(), fmt("protected log, item ", typeOf(eventItem()))), cancelEvent()], {
    block: "dark oak log",
    priority: "lowest",
  }),
  onRightClick([
    when(
      hasEntityTag(clickedEntity(), "protected"),
      send(player(), "protected armor stand"),
      cancelEvent(),
    ),
  ]),
  // An item to use in the air. Such a click reads as cancelled from
  // the start (there is no block to use); cancelEvent() still keeps
  // the item from being thrown.
  onRightClick([
    when(
      equals(typeOf(eventItem()), item("ender pearl")),
      send(player(), fmt("no pearls, block ", eventBlock())),
      cancelEvent(),
    ),
  ]),
);
