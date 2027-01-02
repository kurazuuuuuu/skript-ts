import type { EntityExpr, Script, Stmt } from "../src/index.js";
import {
  actor,
  addEntityTag,
  command,
  defineActor,
  item,
  location,
  lookAt,
  moveTo,
  removeActor,
  script,
  setAi,
  setEquipment,
  setTargetOf,
  summonActor,
  wait,
} from "../src/index.js";

// Calm actors (engine-only): a villager and a zombie that only walk and
// look where the script tells them. The behavior suite puts a monster next
// to the villager, and the villager and a player next to the zombie. The
// "wild" ones are the same without `calm`, to compare: they have no home
// and only come with /calmwild.
const VILLAGER = [6300.5, -60, 6300.5] as const;
const ZOMBIE = [6300.5, -60, 6330.5] as const;
const GOAL = 12;

/** The sun would burn a zombie without a helmet. */
const zombie = (tag: string) => (self: EntityExpr) => [
  setEquipment(self, "helmet", item("iron helmet")),
  addEntityTag(self, tag),
];

/** One call is enough: nothing else comes into the mind of a calm actor. */
const walk = (id: string, [x, y, z]: readonly [number, number, number]): Stmt =>
  moveTo(actor(id), location(x + GOAL, y, z));

export const actorcalmScript: Script = script(
  defineActor("calm_villager", { type: "villager", at: VILLAGER, calm: true }, (self) => [
    addEntityTag(self, "calm_villager"),
  ]),
  defineActor(
    "calm_zombie",
    { type: "zombie", at: ZOMBIE, calm: true, lookAtPlayers: true },
    zombie("calm_zombie"),
  ),
  defineActor("wild_villager", { type: "villager" }, (self) => [
    addEntityTag(self, "wild_villager"),
  ]),
  defineActor("wild_zombie", { type: "zombie" }, zombie("wild_zombie")),

  command("calmwalk", null, [walk("calm_villager", VILLAGER), walk("calm_zombie", ZOMBIE)]),
  command("calmlook", null, [lookAt(actor("calm_villager"), location(6300.5, -50, 6306.5))]),
  // It may be told to attack, but does not know how.
  command("calmattack", null, [setTargetOf(actor("calm_zombie"), actor("calm_villager"))]),
  command("calmai", null, [
    setAi(actor("calm_villager"), false),
    setAi(actor("calm_zombie"), false),
    wait(5, "ticks"),
    setAi(actor("calm_villager"), true),
    setAi(actor("calm_zombie"), true),
  ]),
  command("calmhome", null, [summonActor("calm_villager"), summonActor("calm_zombie")]),
  command("calmwild", null, [
    removeActor("calm_villager"),
    removeActor("calm_zombie"),
    summonActor("wild_villager", location(...VILLAGER)),
    summonActor("wild_zombie", location(...ZOMBIE)),
  ]),
  command("calmend", null, [
    removeActor("wild_villager"),
    removeActor("wild_zombie"),
    summonActor("calm_villager"),
    summonActor("calm_zombie"),
  ]),
);
