import {
  addEntityTag,
  broadcast,
  command,
  deleteVar,
  fmt,
  heal,
  healthOf,
  isSet,
  lastSpawnedEntity,
  listAdd,
  localList,
  localVar,
  location,
  loopList,
  loopValue,
  maxHealthOf,
  nameOf,
  not,
  num,
  player,
  removeFrom,
  script,
  send,
  set,
  setAi,
  setHealth,
  spawnEntity,
  str,
  typeOf,
  variable,
  wait,
  whileLoop,
  world,
} from "../src/index.js";
import type { Script } from "../src/index.js";

// An entity that is gone (killed, or its chunk was unloaded) while a
// variable still holds it, and a player who leaves and comes back.
// Measured on the real Skript 2.17.1, the same in the engine: the
// variable stays set, but the health of what is gone reads 0,
// whatever is written to it. A variable that holds a player, global
// or local, is that player again once they are back.
//
//   /stalespawn   (console) a cow with 4 of its 5 hearts
//   /staleread    (console) what the variable says about the cow
//   /stalewrite   (console) set, heal and lower its health, reading it each time
//   /stalewait    (player) keep the player in variables, and greet
//                 them through these after /stalego
//   /staleplayer  (console) the health of the kept player
//   /stalehealplayer  (console) set and heal the health of that player
const report = (step: string) =>
  broadcast(
    fmt(
      `stale ${step}: `,
      typeOf(variable("stalecow")),
      " ",
      healthOf(variable("stalecow")),
      "/",
      maxHealthOf(variable("stalecow")),
    ),
  );

export const staleScript: Script = script(
  command("stalespawn", null, [
    spawnEntity("cow", location(8008, -60, 8008, world("world"))),
    // Through a local variable: Skript warns at load time when it
    // can see that a global one is given an entity.
    set(localVar("cow"), lastSpawnedEntity()),
    setAi(localVar("cow"), false),
    addEntityTag(localVar("cow"), "stalecow"),
    setHealth(localVar("cow"), num(4)),
    set(variable("stalecow"), localVar("cow")),
    report("spawned"),
  ]),
  command("staleread", null, [report("read")]),
  command("stalewrite", null, [
    setHealth(variable("stalecow"), num(3)),
    report("set"),
    heal(variable("stalecow"), num(1)),
    report("healed by 1"),
    heal(variable("stalecow")),
    report("healed"),
    removeFrom(healthOf(variable("stalecow")), num(1)),
    report("lowered by 1"),
  ]),
  command("stalewait", null, [
    deleteVar(variable("stalego")),
    set(variable("staleplayer"), player()),
    set(localVar("me"), player()),
    listAdd(localList("all"), player()),
    send(player(), str("stale: waiting")),
    whileLoop(not(isSet(variable("stalego"))), [wait(1, "ticks")]),
    broadcast(fmt("stale back: ", nameOf(localVar("me")), " ", healthOf(localVar("me")))),
    send(localVar("me"), str("stale: hello from the local variable")),
    loopList(localList("all"), [send(loopValue(), str("stale: hello from the local list"))]),
  ]),
  command("staleplayer", null, [
    broadcast(fmt("stale player: ", healthOf(variable("staleplayer")))),
  ]),
  // The player is dead and has not respawned: healing counts from 0,
  // and what is written stays on the player.
  command("stalehealplayer", null, [
    setHealth(variable("staleplayer"), num(3)),
    heal(variable("staleplayer"), num(2)),
    broadcast(fmt("stale healed player: ", healthOf(variable("staleplayer")))),
  ]),
  command("stalego", null, [set(variable("stalego"), num(1))]),
);
