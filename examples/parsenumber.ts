import type { Script } from "../src/index.js";
import {
  add,
  argument,
  asNum,
  chatMessage,
  command,
  fmt,
  greaterThan,
  isSet,
  localVar,
  loopTimes,
  times,
  onChat,
  parseNumber,
  player,
  script,
  send,
  set,
  splitText,
  str,
  loopList,
  loopValue,
  when,
} from "../src/index.js";

// A number that a player typed as text, core language.
const price = localVar("price");
const sum = localVar("sum");
const typed = parseNumber(argument(1));

export const parseNumberScript: Script = script(
  // The usual way: read it once, then test whether it was a number.
  onChat([
    set(price, parseNumber(chatMessage())),
    when(isSet(price), send(player(), fmt("price: ", times(price, 2)))),
  ]),
  // Every text between the bars, as it is, with the spaces.
  command("pnlist", "text", [
    loopList(splitText(argument(1), str("|")), [
      send(player(), fmt("pn [", loopValue(), "] ", parseNumber(loopValue()))),
    ]),
    send(player(), "pnlist: done"),
  ]),
  command("pnuse", "text", [
    set(sum, 0),
    loopTimes(asNum(typed), [add(sum, 2)]),
    when(greaterThan(typed, 3), send(player(), "pn: more than 3")),
    send(player(), fmt("pn: ", sum, ", ", times(asNum(typed), 1000))),
    send(player(), "pnuse: done"),
  ]),
);
