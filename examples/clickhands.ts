import type { Script } from "../src/index.js";
import {
  cancelEvent,
  clickedHand,
  equals,
  eventItem,
  fmt,
  onRightClick,
  player,
  script,
  send,
  typeOf,
  when,
} from "../src/index.js";

// Right clicks by hand: ENGINE-ONLY, as Skript's click event does
// not tell the hands apart. The handlers only answer to clicks on
// purpur blocks, so that they stay out of the way of other samples.
export const clickHandsScript: Script = script(
  // One click, one message, whichever hand it was.
  onRightClick([send(player(), fmt("click ", clickedHand(), " ", typeOf(eventItem())))], {
    block: "purpur block",
  }),
  onRightClick([send(player(), fmt("main ", typeOf(eventItem())))], {
    block: "purpur block",
    hand: "main",
  }),
  onRightClick([send(player(), fmt("off ", typeOf(eventItem())))], {
    block: "purpur block",
    hand: "off",
  }),
  // Once for each hand that clicked.
  onRightClick([send(player(), fmt("any ", clickedHand()))], {
    block: "purpur block",
    hand: "any",
  }),
  // Only the off hand is refused: the main hand still acts.
  onRightClick([when(equals(clickedHand(), "off"), cancelEvent())], {
    block: "oak log",
    item: "golden axe",
    hand: "off",
  }),
);
