import type { Script } from "../src/index.js";
import {
  add,
  argument,
  asNum,
  cmdArg,
  command,
  equals,
  fmt,
  greaterOrEqual,
  greaterThan,
  lessOrEqual,
  lessThan,
  listAdd,
  localList,
  localVar,
  loopTimes,
  parseNumber,
  player,
  script,
  send,
  set,
  times,
  when,
} from "../src/index.js";

// How two numbers relate, core language. Sums of decimals are a little
// off in every language (0.1 + 0.2 is 0.30000000000000004); in a
// comparison, numbers this close are equal.
const a = localVar("a");
const b = localVar("b");
const relations = localList("relations");

export const numberCompareScript: Script = script(
  command(
    "numcmp",
    [cmdArg("text"), cmdArg("text")],
    [
      set(a, asNum(parseNumber(argument(1)))),
      set(b, asNum(parseNumber(argument(2)))),
      when(equals(a, b), listAdd(relations, "is")),
      when(lessThan(a, b), listAdd(relations, "below")),
      when(lessOrEqual(a, b), listAdd(relations, "at most")),
      when(greaterThan(a, b), listAdd(relations, "above")),
      when(greaterOrEqual(a, b), listAdd(relations, "at least")),
      send(player(), fmt("numcmp: ", a, " ", b, ", ", relations, ", times ", times(a, b))),
    ],
  ),
  // Ten dimes are a coin.
  command("dimes", null, [
    set(a, 0),
    loopTimes(10, [add(a, 0.1)]),
    when(greaterOrEqual(a, 1), send(player(), fmt("dimes: enough with ", a))),
    when(lessThan(a, 1), send(player(), "dimes: not enough")),
  ]),
);
