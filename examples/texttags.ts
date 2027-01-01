import {
  broadcast,
  colored,
  command,
  fmt,
  localVar,
  player,
  script,
  set,
  str,
  uncolored,
} from "../src/index.js";
import type { Script } from "../src/index.js";

// The tags in a text that color and style it, the same in both runtimes.
// Measured on Skript 2.17.1.
//
//   /tags         one line for each
//   /tagsvalues   a value inside of a tag, and the texts of colored()
const LINES = [
  "<#ff8800>a</#ff8800>b",
  "<#f80>a",
  "<##FF8800>a",
  "<color:#ff8800>a</color>b",
  "<c:red>a</c>b",
  "<c:orange>a",
  "<orange>a</orange>b",
  "<light red>a</light_red>b",
  "<LIGHT_BLUE>a",
  "<Light Blue>a",
  "<brown>a",
  "<grey>a</grey>b",
  "<cyan>a<turquoise>b<lime>c<pink>d<silver>e",
  "<red>a<#ff8800>b</#ff8800>c",
  "<bold>a<red>b</red>c",
  "<red>a<bold>b</red>c</bold>d",
  "<bold><red>a",
  "<underline>a<magic>b",
  "<bold>a<!bold>b</!bold>c",
  "<bold>a<bold:false>b</bold:false>c",
  "<red>a<r>b",
  "a<newline>b<br>c",
  "<red/>a",
  "\\<red>a",
  "<dark-red>a",
  "</red>a",
];
const text = localVar("text");

export default script(
  command(
    "tags",
    null,
    LINES.map((line, i) => broadcast(`tag ${i} ${line}`)),
  ),
  command("tagsvalues", null, [
    broadcast(fmt("tag player <#ff8800>", player(), "</#ff8800>!")),
    set(text, colored(str("<orange>a</orange>b"))),
    broadcast(fmt("tag colored ", text)),
    broadcast(fmt("tag uncolored ", uncolored(text))),
  ]),
) satisfies Script;
