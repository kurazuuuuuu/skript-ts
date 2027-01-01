import type { Script } from "../src/index.js";
import {
  argument,
  asNum,
  command,
  fmt,
  localVar,
  player,
  script,
  send,
  set,
  surfaceY,
  world,
} from "../src/index.js";
import type { Expr, Stmt } from "../src/index.js";

// The height of the ground without counting leaves (engine-only): what
// surfaceY() says, and what it says in a forest. Skript 2.17.1 has no
// expression for it, so this sample has no .sk form.

const tell = (name: string, value: Expr): Stmt[] => [
  set(localVar("value"), value),
  send(player(), fmt(`terrain2 ${name}: `, localVar("value"))),
];

export const terrain2Script: Script = script(
  command(
    "tr2height",
    [
      { type: "number", optional: false },
      { type: "number", optional: false },
    ],
    [
      ...tell("height", surfaceY(asNum(argument(1)), asNum(argument(2)))),
      ...tell(
        "without leaves",
        surfaceY(asNum(argument(1)), asNum(argument(2)), { ignoreLeaves: true }),
      ),
    ],
  ),

  command("tr2nothing", null, [
    ...tell("far without leaves", surfaceY(20_000, 20_000, { ignoreLeaves: true })),
    ...tell("no number", surfaceY(asNum(localVar("nothing")), 0, { ignoreLeaves: true })),
    ...tell("no world", surfaceY(0, 0, { ignoreLeaves: true, world: world("nowhere") })),
  ]),
);
