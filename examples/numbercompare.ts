import type { Script } from "../src/index.js";
import {
  add,
  argument,
  asNum,
  cmdArg,
  command,
  contains,
  equals,
  fmt,
  greaterOrEqual,
  greaterThan,
  lessOrEqual,
  lessThan,
  listAdd,
  listRemove,
  localList,
  localVar,
  loopTimes,
  notEquals,
  parseNumber,
  player,
  plus,
  script,
  send,
  set,
  sortedList,
  times,
  when,
} from "../src/index.js";

// How two numbers relate, core language. Sums of decimals are a little
// off in every language (0.1 + 0.2 is 0.30000000000000004); in a
// comparison, numbers this close are equal.
const a = localVar("a");
const b = localVar("b");
const relations = localList("relations");
const sums = localList("sums");
const zero = localVar("zero");
const seen = localList("seen");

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
  // The same in lists. As an index, the negative zero is one of its own.
  command("sums", null, [
    set(a, plus(0.1, 0.2)),
    set(b, times(0, -1.5)),
    when(notEquals(a, 0.3), send(player(), "sums: not equal")),
    listAdd(sums, 0.3),
    listAdd(sums, 1),
    when(contains(sums, a), send(player(), "sums: among them")),
    listRemove(sums, a),
    send(player(), fmt("sums: left ", sums)),
    listAdd(sums, b),
    listAdd(sums, 0),
    listAdd(sums, b),
    listAdd(sums, -1),
    send(player(), fmt("sums: sorted ", sortedList(sums))),
    set(zero, 0),
    set(localVar("seen", zero), "zero"),
    set(localVar("seen", b), "negative"),
    send(player(), fmt("sums: seen ", localVar("seen", zero), ", ", seen)),
    send(player(), "sums: done"),
  ]),
);
