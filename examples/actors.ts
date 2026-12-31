import type { Script } from "../src/index.js";
import {
  actor,
  addEntityTag,
  argument,
  broadcast,
  clickedEntity,
  cmdArg,
  command,
  defineActor,
  fmt,
  isActor,
  isSet,
  location,
  onDeath,
  onRightClick,
  player,
  removeActor,
  script,
  send,
  setAi,
  setCustomName,
  setCustomNameVisible,
  setDisplay,
  setEquipment,
  item,
  str,
  summonActor,
  teleport,
  victim,
  when,
} from "../src/index.js";

// Actors (engine-only): entities the engine puts into the world and
// takes out again, always one per id.
//
//   smith   a shopkeeper with a home: there whenever its chunk is loaded
//   sign    the text over its head, a display entity with a home
//   hag     no home: a fight that starts with /hag (or /haglair) and ends with it
//   porter  a villager, whom lightning would turn into a witch
//   koi     a fish, which a bucket would carry away
//   grump   takes itself away as soon as it appears
export const actorsScript: Script = script(
  defineActor(
    "smith",
    { at: [6008.5, -60, 6008.5, 180], skin: "jeb_", invulnerable: true },
    (self) => [
      setCustomName(self, str("&6Smith")),
      setCustomNameVisible(self, true),
      setEquipment(self, "mainhand", item("iron pickaxe")),
      addEntityTag(self, "actor-smith"),
      broadcast(str("smith appeared")),
    ],
  ),
  defineActor("sign", { type: "text display", at: [6008.5, -57.5, 6008.5] }, (self) => [
    setDisplay(self, { text: "Open all day", billboard: "center" }),
    addEntityTag(self, "actor-sign"),
  ]),
  onRightClick(
    [when(isActor(clickedEntity(), "smith"), send(player(), str("Smith: What will it be?")))],
    { entity: "mannequin" },
  ),

  defineActor("hag", { type: "witch" }, (self) => [
    setAi(self, false),
    addEntityTag(self, "actor-hag"),
  ]),
  command("hag", null, [summonActor("hag", location(6012.5, -60, 6008.5))]),
  // Far away, where no chunk is loaded: she waits there for the player.
  command("haglair", null, [
    summonActor("hag", location(3000.5, -60, 3000.5)),
    when(isSet(actor("hag")), send(player(), str("The hag awaits you."))),
    teleport(player(), location(3000.5, -60, 3006.5)),
  ]),
  onDeath([when(isActor(victim(), "hag"), broadcast(str("the hag has fallen")))], {
    victim: "witch",
  }),

  defineActor("porter", { type: "villager", at: [6004.5, -60, 6004.5] }, (self) => [
    addEntityTag(self, "actor-porter"),
  ]),
  defineActor("koi", { type: "cod", at: [6009.5, -60, 6011.5], invulnerable: true }, (self) => [
    setAi(self, false),
    addEntityTag(self, "actor-koi"),
  ]),
  defineActor("grump", { type: "villager", at: [6008.5, -60, 6012.5] }, (self) => [
    addEntityTag(self, "actor-grump"),
    removeActor("grump"),
  ]),

  // For the behavior suite.
  command("actorsummon", [cmdArg("text")], [summonActor(argument(1))]),
  command("actorremove", [cmdArg("text")], [removeActor(argument(1))]),
  command(
    "actorstate",
    [cmdArg("text")],
    [
      when(isSet(actor(argument(1))), broadcast(fmt("state ", argument(1), ": here"))),
      broadcast(fmt("state ", argument(1), ": asked")),
    ],
  ),
);
