import {
  argument,
  blockAt,
  bool,
  broadcast,
  cmdArg,
  command,
  equals,
  fmt,
  ifElse,
  isSet,
  lastSpawnedEntity,
  listAdd,
  listVar,
  location,
  localVar,
  locationOf,
  loopIndex,
  loopList,
  loopValue,
  nameOf,
  num,
  player,
  script,
  send,
  set,
  spawnEntity,
  sqrt,
  str,
  variable,
  worldOf,
} from "../src/index.js";
import type { Script } from "../src/index.js";

// Which variable values survive a server restart, measured on the
// real Skript 2.17.1 and the same in the engine. A stored player
// comes back as a reference to that player: connected, it is them
// again; otherwise it is an offline player with a name and a last
// location. Worlds, blocks and NaN come back as they were. Other
// entities do not, and must not keep the rest from being saved.
//
//   /varfill   (player) store one value of each kind
//   /varread   (console) show what is there
//   /varsame <player>   (console) is that the stored player? The same
//              person counts, connected or not.
export const varrestartScript: Script = script(
  command("varfill", null, [
    // The value that cannot be saved comes first, in and outside the list.
    spawnEntity("zombie", locationOf(player())),
    // Through a local variable: Skript warns at load time when it
    // can see that a global one is given an entity.
    set(localVar("mob"), lastSpawnedEntity()),
    set(variable("varrestartzombie"), localVar("mob")),
    set(variable("varrestart", str("zombie")), localVar("mob")),
    set(variable("varrestartplayer"), player()),
    set(variable("varrestart", str("player")), player()),
    set(variable("varrestart", str("world")), worldOf(player())),
    set(variable("varrestart", str("block")), blockAt(location(0, 200, 0, worldOf(player())))),
    set(variable("varrestart", str("nan")), sqrt(-1)),
    set(variable("varrestart", str("text")), str("kept")),
    set(variable("varrestart", str("number")), num(1.5)),
    set(variable("varrestart", str("boolean")), bool(true)),
    listAdd(listVar("varrestartadded"), str("added")),
    set(variable("varrestartlast"), str("kept too")),
    send(player(), str("varfill: done")),
  ]),
  command(
    "varsame",
    [cmdArg("offlinePlayer")],
    [
      ifElse(
        equals(variable("varrestartplayer"), argument(1)),
        [broadcast(str("varsame: yes"))],
        [broadcast(str("varsame: no"))],
      ),
    ],
  ),
  command("varread", null, [
    loopList(listVar("varrestart"), [broadcast(fmt("varread: ", loopIndex(), " = ", loopValue()))]),
    ifElse(
      isSet(variable("varrestartzombie")),
      [broadcast(str("varread: the zombie is set"))],
      [broadcast(str("varread: the zombie is not set"))],
    ),
    broadcast(fmt("varread: last = ", variable("varrestartlast"))),
    broadcast(
      fmt(
        "varread: ",
        nameOf(variable("varrestartplayer")),
        " in ",
        worldOf(locationOf(variable("varrestartplayer"))),
      ),
    ),
    send(variable("varrestartplayer"), str("varread: hello")),
    broadcast(str("varread: done")),
  ]),
);
