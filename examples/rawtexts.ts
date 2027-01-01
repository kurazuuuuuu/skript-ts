import {
  argument,
  broadcast,
  chatMessage,
  cmdArg,
  colored,
  command,
  contains,
  equals,
  firstChars,
  fmt,
  ifElse,
  item,
  localVar,
  nameOf,
  num,
  onChat,
  script,
  set,
  startsWith,
  str,
  textLength,
  uncolored,
  withName,
} from "../src/index.js";
import type { Cond, Expr, Script, Stmt } from "../src/index.js";

// A text stays as it is written: its color codes and tags count as
// characters, and are read when something shows the text. So a text that a
// player typed can color a message. Measured on Skript 2.17.1.
//
//   /rawshow <text>   a text from a player, shown in several ways
//   /rawjoin <name>   parts that are a tag only together
//   /rawcount         lengths, cuts and comparisons
//   raw ...           (chat) what of it a chat message has
const typed = argument(1);
const text = localVar("text");
const named = (name: Expr): Expr => nameOf(withName(item("stone"), name));
const check = (name: string, cond: Cond): Stmt =>
  ifElse(cond, [broadcast(`raw ${name}: yes`)], [broadcast(`raw ${name}: no`)]);

export default script(
  command(
    "rawshow",
    [cmdArg("text")],
    [
      broadcast(fmt("raw arg ", typed, " end")),
      set(text, typed),
      broadcast(fmt("raw variable ", text, " end")),
      broadcast(fmt("raw name ", named(typed), " end")),
      broadcast(fmt("raw colored ", colored(typed), " end")),
      broadcast(fmt("raw uncolored ", uncolored(typed), " end")),
    ],
  ),
  command(
    "rawjoin",
    [cmdArg("text")],
    [
      broadcast(fmt("raw joined <", typed, ">x")),
      broadcast(fmt("raw escaped \\<", typed, ">x")),
      broadcast(fmt("raw code &", typed, "x")),
      // <newline> counts only in a text without values, written where it is shown.
      broadcast(str("raw line a<newline>b")),
      broadcast(fmt("raw line <newline>", typed)),
      set(text, str("a<newline>b")),
      broadcast(fmt("raw line ", text)),
    ],
  ),
  command("rawcount", null, [
    set(text, str("<red>abc")),
    broadcast(fmt("raw length ", textLength(text))),
    broadcast(fmt("raw length of colored ", textLength(colored(text)))),
    broadcast(fmt("raw first ", firstChars(text, num(6)), " end")),
    check("starts with <", startsWith(text, str("<"))),
    check("contains red", contains(text, str("red"))),
    check("equals the code", equals(text, str("&cabc"))),
    check("colored equals the code", equals(colored(text), str("&cabc"))),
    check("colored equals the tag", equals(colored(text), str("<red>abc"))),
    check("colored equals the plain text", equals(colored(text), str("abc"))),
    check("colored contains the code", contains(colored(text), str("&c"))),
    // A name that is read back is a formatted text.
    check("name equals the code", equals(named(text), str("&cabc"))),
    check("name equals the plain text", equals(named(text), str("abc"))),
  ]),
  onChat([
    ifElse(startsWith(chatMessage(), str("raw ")), [
      broadcast(fmt("raw chat: ", chatMessage(), " end")),
      broadcast(fmt("raw chat colored: ", colored(chatMessage()), " end")),
    ]),
  ]),
) satisfies Script;
