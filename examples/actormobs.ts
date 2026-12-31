import type { Script } from "../src/index.js";
import {
  blockAt,
  broadcast,
  command,
  defineActor,
  deleteVar,
  executeConsoleCommand,
  isSet,
  localVar,
  location,
  memoryVar,
  script,
  set,
  setDisplay,
  str,
  summonActor,
  when,
} from "../src/index.js";

// Actors (engine-only) whose type can vanish into something that is
// saved: a player's shoulder, a hive, a stone, a statue. The behavior
// suite tempts them and watches the log for a second appearance.
const appeared = (name: string) => [broadcast(str(`${name} appeared`))];

const reloadSoon = memoryVar("actormobs.reload");

export const actormobsScript: Script = script(
  defineActor("parrot", { type: "parrot", at: [6101.5, -60, 6101.5] }, appeared("parrot")),
  defineActor("bee", { type: "bee", at: [6105.5, -60, 6101.5] }, appeared("bee")),
  defineActor(
    "silverfish",
    { type: "silverfish", at: [6109.5, -60, 6101.5] },
    appeared("silverfish"),
  ),
  defineActor("golem", { type: "copper golem", at: [6109.5, -60, 6109.5] }, appeared("golem")),

  // Reloads the scripts while the actors appear. The engine happens to
  // take the clerk first, so all the others are still to come then.
  defineActor("clerk", { type: "text display", at: [6105.5, -57.5, 6105.5] }, (self) => [
    setDisplay(self, { text: "Back soon" }),
    when(isSet(reloadSoon), deleteVar(reloadSoon), executeConsoleCommand("skript-ts reload")),
  ]),
  command("actorreload", null, [set(reloadSoon, true), executeConsoleCommand("skript-ts reload")]),

  // Its home is in a world that this server does not have.
  defineActor("guest", { type: "item display", at: [0.5, 64, 0.5], world: "actormobs_none" }),
  command("actorguest", null, [
    set(localVar("block"), blockAt(location(6107, -60, 6107))),
    summonActor("guest", localVar("block")),
  ]),
  command("actorguesthome", null, [summonActor("guest")]),
);
