import type { Script } from "../src/index.js";
import {
  argument,
  asNum,
  biomeOf,
  blockAt,
  chunkLoaded,
  command,
  contains,
  equals,
  fmt,
  ifElse,
  isSet,
  localVar,
  location,
  locationOf,
  player,
  plus,
  script,
  send,
  set,
  surfaceY,
  teleport,
  when,
  world,
  worldOf,
  xOf,
  zOf,
} from "../src/index.js";
import type { Expr, Stmt } from "../src/index.js";

// Reading the terrain: the height of the ground and the biome. The same
// under Skript and the engine, and a chunk that is not loaded stays so.

const tell = (name: string, value: Expr): Stmt[] => [
  set(localVar("value"), value),
  send(player(), fmt(`terrain ${name}: `, localVar("value"))),
];

export const terrainScript: Script = script(
  // Put the player on top of whatever is above them.
  command("trtop", null, [
    set(localVar("y"), surfaceY(xOf(player()), zOf(player()), worldOf(player()))),
    when(
      isSet(localVar("y")),
      teleport(
        player(),
        location(xOf(player()), asNum(localVar("y")), zOf(player()), worldOf(player())),
      ),
    ),
    ...tell("top", localVar("y")),
  ]),

  command(
    "trheight",
    [
      { type: "number", optional: false },
      { type: "number", optional: false },
    ],
    [
      ...tell("height", surfaceY(asNum(argument(1)), asNum(argument(2)))),
      ...tell("height above", plus(surfaceY(asNum(argument(1)), asNum(argument(2))), 3)),
    ],
  ),

  command("trbiome", null, [
    ...tell("biome", biomeOf(player())),
    ...tell("biome at the block", biomeOf(blockAt(locationOf(player())))),
    when(equals(biomeOf(player()), "Desert"), ...tell("dry", biomeOf(player()))),
    when(contains(biomeOf(player()), "forest"), ...tell("trees", biomeOf(player()))),
  ]),

  // Nobody is there, so no chunk is loaded: no height, but a biome.
  command("trfar", null, [
    ...tell("far height", surfaceY(20_000, 20_000)),
    ...tell("far biome", biomeOf(location(20_000, 64, 20_000))),
    ifElse(chunkLoaded(location(20_000, 0, 20_000)), tell("far is loaded", player()), [
      send(player(), "terrain far: not loaded"),
    ]),
  ]),

  command("trnothing", null, [
    ...tell("no number", surfaceY(asNum(localVar("nothing")), 0)),
    ...tell("no world", surfaceY(0, 0, world("nowhere"))),
    ...tell("no place", biomeOf(localVar("nothing"))),
    ...tell("no place's world", biomeOf(location(0, 0, 0, world("nowhere")))),
    ...tell("beyond the edge", surfaceY(3e9, 0)),
  ]),
);
