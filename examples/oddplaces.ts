import {
  blockAt,
  broadcast,
  command,
  fmt,
  localVar,
  location,
  num,
  offsetLocation,
  relativeBlock,
  script,
  set,
  xOf,
  yOf,
  zOf,
} from "../src/index.js";
import type { PlaceExprInput, Script, Stmt } from "../src/index.js";

// relativeBlock with a distance that is no whole number, and
// offsetLocation with one that has no value. Measured on Skript 2.17.1,
// the same in both runtimes.
//
//   /opsteps     from the feet and from a block
//   /opnothing   from a location
const say = (...parts: Parameters<typeof fmt>): Stmt => broadcast(fmt("op ", ...parts));
const feet = location(700.5, -60, 620.5);
const block = localVar("block");
const nothing = localVar("nothing");
const place = (name: string, at: PlaceExprInput): Stmt[] => [
  set(localVar("at"), at),
  say(name, " ", xOf(localVar("at")), " ", yOf(localVar("at")), " ", zOf(localVar("at"))),
];

export default script(
  command("opsteps", null, [
    set(block, blockAt(feet)),
    ...place("above feet", relativeBlock(feet, "above", 2.5)),
    ...place("above block", relativeBlock(block, "above", 2.5)),
    ...place("east", relativeBlock(feet, "east", 0.4)),
    ...place("west", relativeBlock(feet, "west", 1.6)),
  ]),
  command("opnothing", null, [...place("offset", offsetLocation(feet, nothing, num(3), num(0)))]),
) satisfies Script;
