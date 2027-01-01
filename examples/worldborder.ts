import type { Script } from "../src/index.js";
import {
  argument,
  asNum,
  borderCenter,
  borderSize,
  command,
  fmt,
  localVar,
  location,
  num,
  player,
  script,
  send,
  set,
  setBorderCenter,
  setBorderSize,
  timespan,
  wait,
  world,
} from "../src/index.js";
import type { Stmt } from "../src/index.js";

// The border of a world, at once and over a time. The same under Skript
// and the engine.

const WORLD = world("world");

const tellSize = (name: string): Stmt[] => [
  set(localVar("size"), borderSize(WORLD)),
  send(player(), fmt(`border ${name}: `, localVar("size"))),
];
const tellCenter = (name: string): Stmt[] => [
  set(localVar("center"), borderCenter(WORLD)),
  send(player(), fmt(`border ${name}: `, localVar("center"))),
];

export const worldBorderScript: Script = script(
  // The arena closes in: from 200 to 100 blocks within four seconds. The
  // trigger goes on at once, and borderSize follows the border.
  command("wbshrink", null, [
    setBorderSize(WORLD, 200),
    setBorderSize(WORLD, 100, timespan(4, "seconds")),
    ...tellSize("start"),
    wait(2, "seconds"),
    ...tellSize("half way"),
    wait(3, "seconds"),
    ...tellSize("end"),
  ]),

  command("wbgrow", null, [
    setBorderSize(WORLD, 100),
    setBorderSize(WORLD, 200, timespan(1, "seconds")),
    wait(2, "seconds"),
    ...tellSize("grown"),
  ]),

  // Setting the size stops a border that moves.
  command("wbstop", null, [
    setBorderSize(WORLD, 200),
    setBorderSize(WORLD, 100, timespan(60, "seconds")),
    wait(1, "seconds"),
    setBorderSize(WORLD, 150),
    wait(1, "seconds"),
    ...tellSize("stopped"),
  ]),

  // Whole seconds count: 39 ticks are one second, 19 ticks none.
  command("wbticks", null, [
    setBorderSize(WORLD, 200),
    setBorderSize(WORLD, 100, timespan(39, "ticks")),
    wait(25, "ticks"),
    ...tellSize("39 ticks"),
    setBorderSize(WORLD, 200, timespan(19, "ticks")),
    ...tellSize("19 ticks"),
  ]),

  command("wbsize", "number", [setBorderSize(WORLD, asNum(argument(1))), ...tellSize("size")]),

  command("wbcenter", null, [
    setBorderCenter(WORLD, location(10.5, 70, -20)),
    ...tellCenter("center"),
    setBorderCenter(WORLD, location(num(1e9), 70, 0)),
    ...tellCenter("far center"),
    setBorderCenter(WORLD, location(0, 0, 0)),
  ]),

  // Without a value nothing changes; without a time it is at once.
  command("wbnothing", null, [
    setBorderSize(WORLD, 200),
    setBorderSize(WORLD, asNum(localVar("nothing"))),
    setBorderSize(WORLD, asNum(localVar("nothing")), timespan(1, "seconds")),
    setBorderSize(world("nowhere"), 5),
    setBorderCenter(WORLD, localVar("nothing")),
    ...tellSize("no size"),
    ...tellCenter("no center"),
    setBorderSize(WORLD, 100, localVar("nothing")),
    ...tellSize("no time"),
    set(localVar("size"), borderSize(world("nowhere"))),
    send(player(), fmt("border no world: ", localVar("size"))),
  ]),
);
