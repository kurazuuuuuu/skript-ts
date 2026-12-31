import type { Script } from "../src/index.js";
import {
  argument,
  blockAt,
  command,
  equals,
  fallDistanceOf,
  fmt,
  healthOf,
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
  command("hearts", null, [
    send(player(), fmt("hearts: ", healthOf(player()))),
    send(player(), "hearts: done"),
  ]),
);
