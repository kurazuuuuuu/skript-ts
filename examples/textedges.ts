import {
  broadcast,
  command,
  dateFromUnix,
  dividedBy,
  endsWith,
  fmt,
  ifElse,
  isSet,
  item,
  joinText,
  lastChars,
  listAdd,
  listSize,
  localList,
  localVar,
  max,
  min,
  not,
  num,
  player,
  plus,
  randomInteger,
  randomNumber,
  round,
  script,
  set,
  startsWith,
  str,
  unixTimestamp,
  variable,
  whileLoop,
  withAmount,
} from "../src/index.js";
import type { Expr, Script, Stmt, Value } from "../src/index.js";

// Texts and numbers at their edges, the same in both runtimes. Measured
// on Skript 2.17.1.
//
//   /tenot      not(startsWith) and not(endsWith) without an else, also
//               when there is no text to look at
//   /tenumbers  numbers that are written out, lists in min and max, bounds
//               that are no number
const says = (what: string, value: Value): Stmt => broadcast(fmt(`te ${what}: `, value as Expr));
const greeting = localVar("greeting");
const missing = localVar("missing");
const five = localVar("five");
const numbers = localList("numbers");
const words = localList("words");
const infinity = localVar("infinity");
const notANumber = localVar("nan");
const number = localVar("number");

const yes = (what: string): Stmt[] => [broadcast(`te ${what}: yes`)];

export default script(
  command("tenot", null, [
    set(greeting, str("hello")),
    set(five, num(5)),
    ifElse(not(startsWith(greeting, "he")), yes("hello not he")),
    ifElse(not(startsWith(greeting, "lo")), yes("hello not lo")),
    ifElse(not(endsWith(greeting, "lo")), yes("hello not lo at the end")),
    ifElse(not(endsWith(greeting, "he")), yes("hello not he at the end")),
    ifElse(startsWith(missing, "he"), yes("nothing he")),
    ifElse(not(startsWith(missing, "he")), yes("nothing not he")),
    ifElse(not(endsWith(missing, "he")), yes("nothing not he at the end")),
    ifElse(not(startsWith(greeting, missing)), yes("hello not nothing")),
    ifElse(not(startsWith(five, "5")), yes("five not 5")),
    ifElse(not(startsWith(missing, "he")), yes("else nothing not he"), [
      broadcast("te else nothing he"),
    ]),
    whileLoop(not(startsWith(greeting, "x")), [set(greeting, str("x"))]),
    whileLoop(not(startsWith(missing, "x")), [
      set(missing, str("x")),
      broadcast("te loop over nothing"),
    ]),
    says("greeting", greeting),
    listAdd(words, str("apple")),
    listAdd(words, str("avocado")),
    listAdd(words, num(5)),
    ifElse(startsWith(words, "a"), yes("words a")),
    listAdd(words, player()),
    listAdd(words, str("banana")),
    ifElse(not(startsWith(words, "a")), yes("words not a")),
    says("words", joinText(words, str(" "))),
    ifElse(startsWith(str("apple"), words), yes("apple words"), [broadcast("te apple words: no")]),
    says("size of a text", listSize(greeting)),
    set(greeting, withAmount(item("stone"), 5)),
    says("size of five stones", listSize(greeting)),
  ]),
  command("tenumbers", null, [
    set(number, num(0.005)),
    says("written", num(0.005)),
    says("in a variable", number),
    says("written 2.675", num(2.675)),
    set(variable("textedges", num(4)), str("four")),
    set(variable("textedges", num(2.5), num(-1)), str("two levels")),
    set(number, num(4)),
    says("four", variable("textedges", number)),
    says("four as a text", variable("textedges", str("4"))),
    set(number, num(2.5)),
    says("two levels", variable("textedges", number, str("-1"))),
    listAdd(numbers, num(3)),
    listAdd(numbers, str("9")),
    listAdd(numbers, num(1)),
    says("max", max(numbers)),
    says("min", min(numbers)),
    says("max with 7", max(numbers, num(7))),
    says("min with nothing", min(missing, numbers)),
    set(infinity, dividedBy(num(1), num(0))),
    set(notANumber, dividedBy(num(0), num(0))),
    ifElse(
      isSet(randomNumber(num(1), infinity)),
      [says("random number", str("set"))],
      [says("random number", str("none"))],
    ),
    ifElse(
      isSet(randomInteger(notANumber, num(3))),
      [says("random integer", str("set"))],
      [says("random integer", str("none"))],
    ),
    says("round", round(num(2.5), notANumber)),
    set(greeting, str("abc")),
    set(number, num(2.5)),
    says("last 2.5", lastChars(greeting, number)),
    set(number, num(0.5)),
    says("last 0.5", lastChars(greeting, number)),
    says("date", unixTimestamp(plus(dateFromUnix(num(1700000000)), missing) as never)),
  ]),
) satisfies Script;
