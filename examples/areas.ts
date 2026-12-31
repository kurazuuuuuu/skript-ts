import type { Script } from "../src/index.js";
import {
  areaName,
  blockAt,
  broadcast,
  command,
  defineArea,
  fmt,
  ifElse,
  isInArea,
  location,
  onAreaEnter,
  onAreaLeave,
  player,
  script,
  send,
} from "../src/index.js";

// Areas (ext-events U3): ENGINE-ONLY. The original's region
// events require a regions plugin, so skript-ts defines its own:
// defineArea() declares a named cuboid (here a 5x3x5 box over the
// behavior test's platform at x/z 400..404), and the engine fires
// enter/leave when a player gets in or out of it, by whatever
// means: on foot, by a teleport, by joining or leaving the server,
// by respawning. isInArea() asks for the state right now.
// The script is the source of truth: definitions are not persisted.
export const areasScript: Script = script(
  defineArea("extzone", location(400, -60, 400), location(404, -58, 404)),
  onAreaEnter([broadcast(fmt(player(), " entered ", areaName()))]),
  onAreaLeave([broadcast(fmt(player(), " left ", areaName()))]),
  command("inzone", null, [
    ifElse(
      isInArea(player(), "extzone"),
      [send(player(), "in the zone")],
      [send(player(), "not in the zone")],
    ),
    // A block or a location will do as well.
    ifElse(isInArea(blockAt(location(404, -58, 404)), "extzone"), [
      send(player(), "the corner is in the zone"),
    ]),
  ]),
);
