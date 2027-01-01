import type { Script } from "../src/index.js";
import {
  argument,
  blockAt,
  command,
  equals,
  fallDistanceOf,
  fmt,
  ifElse,
  isSet,
  lastSpawnedEntity,
  localVar,
  location,
  locationOf,
  pitchOf,
  player,
  script,
  send,
  setFallDistance,
  spawnEntity,
  teleport,
  when,
  worldOf,
  yawOf,
} from "../src/index.js";

// Where somebody looks, and how far they have fallen (core language).
const camp = location(400.5, 101, 400.5);
const ahead = location(402, 101, 400);

export const facingScript: Script = script(
  command("facing", null, [
    send(player(), fmt("facing: yaw ", yawOf(player()), ", pitch ", pitchOf(player()))),
    send(player(), fmt("facing at: ", yawOf(locationOf(player())), ", ", yawOf(blockAt(camp)))),
    send(player(), fmt("facing block: ", yawOf(blockAt(ahead)), ", ", pitchOf(blockAt(ahead)))),
    when(equals(yawOf(player()), 12.3), send(player(), "facing: 12.3")),
    when(isSet(yawOf(localVar("nobody"))), send(player(), "facing: nobody")),
    send(player(), "facing: done"),
  ]),
  // A teleport does not end a fall: the distance so far counts at the landing.
  command("camp", null, [teleport(player(), camp), send(player(), "camp: done")]),
  command("safecamp", null, [
    teleport(player(), camp),
    setFallDistance(player(), 0),
    send(player(), "safecamp: done"),
  ]),
  // A location with a facing: the teleport turns the player to it.
  command("faceeast", null, [
    teleport(player(), location(400.5, 101, 400.5, { yaw: 270, pitch: 45 })),
    send(player(), fmt("facing east: ", yawOf(player()), ", ", pitchOf(player()))),
    send(player(), "faceeast: done"),
  ]),
  // Angles are stored as given (400, 120); the teleport wraps and
  // clamps them, as in Skript.
  command("facewrap", null, [
    teleport(player(), location(400.5, 101, 400.5, { yaw: 400, pitch: 120 })),
    send(player(), fmt("facing wrap: ", yawOf(player()), ", ", pitchOf(player()))),
    send(player(), "facewrap: done"),
  ]),
  // Without a facing the location reads 0, 0 — and a teleport there
  // turns the player level, whatever they looked at before.
  command("facenone", null, [
    teleport(player(), location(400.5, 101, 400.5)),
    send(player(), fmt("facing none: ", yawOf(player()), ", ", pitchOf(player()))),
    send(player(), "facenone: done"),
  ]),
  // A world with no value (or a name with no such world) leaves
  // the location worldless, as in Skript (probed): the facing is
  // still stored, and there is no world to read back.
  command("faceworldnone", null, [
    send(
      player(),
      fmt(
        "facing world none: yaw ",
        yawOf(location(400.5, 101, 400.5, { world: localVar("noworld"), yaw: 270, pitch: 45 })),
        ", pitch ",
        pitchOf(location(400.5, 101, 400.5, { world: localVar("noworld"), yaw: 270, pitch: 45 })),
      ),
    ),
    ifElse(
      isSet(
        worldOf(location(400.5, 101, 400.5, { world: localVar("noworld"), yaw: 270, pitch: 45 })),
      ),
      [send(player(), "facing world: set")],
      [send(player(), "facing world: none")],
    ),
    send(player(), "faceworldnone: done"),
  ]),
  // A location with a facing, read back before any teleport: the
  // angles are stored as given, so yaw reads wrapped to 0-360 and
  // pitch reads as stored.
  command("faceloc", null, [
    send(
      player(),
      fmt(
        "facing loc: ",
        yawOf(location(400.5, 101, 400.5, { yaw: 400, pitch: 120 })),
        ", ",
        pitchOf(location(400.5, 101, 400.5, { yaw: 400, pitch: 120 })),
      ),
    ),
    send(player(), "faceloc: done"),
  ]),
  command("fallset", "number", [
    setFallDistance(player(), argument(1)),
    when(equals(fallDistanceOf(player()), argument(1)), send(player(), "fall: as set")),
    send(player(), fmt("fall: ", fallDistanceOf(player()))),
    spawnEntity("armor stand", camp),
    setFallDistance(lastSpawnedEntity(), argument(1)),
    send(player(), fmt("fall of a stand: ", fallDistanceOf(lastSpawnedEntity()))),
    setFallDistance(player(), 0),
    send(player(), "fallset: done"),
  ]),
);
