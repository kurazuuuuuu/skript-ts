import {
  broadcast,
  callStmt,
  command,
  defineFn,
  executeConsoleCommand,
  fmt,
  item,
  itemCountIn,
  loopPlayer,
  loopPlayers,
  nameOf,
  player,
  script,
  send,
  str,
  wait,
} from "../src/index.js";
import type { ItemName, Script, Stmt } from "../src/index.js";

// Paper holds back a console command issued inside a command()
// body until the body ends or reaches a wait. After a wait,
// commands run in place.

// What the next statement sees of a command: 5 items when it has run
// in place, 0 when it was held back. Typed by a player or on the console.
const giveAndCount = (where: string, what: ItemName): Stmt[] => [
  loopPlayers([
    executeConsoleCommand(fmt("give ", nameOf(loopPlayer()), ` ${what.replace(" ", "_")} 5`)),
    broadcast(fmt(`[hold] ${where}: `, itemCountIn(loopPlayer(), item(what)))),
  ]),
];

const countInFunction = defineFn("hold_count", [], null, giveAndCount("function", "stone"));

export const consoleHoldScript: Script = script(
  command("holdwait", null, [
    executeConsoleCommand(str('tellraw @a "[hold] console 1"')),
    send(player(), str("[hold] script 1")),
    wait(1, "ticks"),
    executeConsoleCommand(str('tellraw @a "[hold] console 2"')),
    send(player(), str("[hold] script 2")),
  ]),
  command("holdend", null, [
    executeConsoleCommand(str('tellraw @a "[hold] console 3"')),
    send(player(), str("[hold] script 3")),
  ]),

  command("holdcount", null, giveAndCount("command", "dirt")),
  // The way around: a wait before the first command.
  command("holdcountwait", null, [wait(1, "ticks"), ...giveAndCount("after a wait", "diamond")]),
  // A function called from the body is still inside it.
  countInFunction,
  command("holdcountfn", null, [callStmt("hold_count")]),
);
