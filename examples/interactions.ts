import type { LocationExpr, Script } from "../src/index.js";
import {
  asPlayer,
  attacker,
  clickedEntity,
  command,
  displayTagged,
  dividedBy,
  fmt,
  hasEntityTag,
  ifElse,
  interactionsTagged,
  interactionTagged,
  isSet,
  lastSpawnedEntity,
  localList,
  localVar,
  locationOf,
  offsetLocation,
  onDamage,
  onRightClick,
  player,
  removeInteraction,
  script,
  send,
  set,
  setDisplay,
  setInteraction,
  spawnEntity,
  spawnInteraction,
  spawnTextDisplay,
  typeOf,
  victim,
  wait,
  when,
} from "../src/index.js";

// Interaction entities: an invisible box over a floating text makes a
// notice board that takes clicks. Everything runs under Skript and under
// the engine.

const at = (dx: number, dy: number, dz: number): LocationExpr =>
  offsetLocation(locationOf(player()), dx, dy, dz);

const board = command("intboard", null, [
  spawnTextDisplay(at(0, 1, 2), "&6Notices", {
    tag: "int-text",
    glowing: true,
    glowColor: "#FF8800",
    persistent: false,
  }),
  spawnInteraction(at(0, 0, 2), {
    width: 1.5,
    height: 2,
    responsive: true,
    tag: "int-board",
    persistent: false,
  }),
  send(player(), fmt("intboard: ", typeOf(lastSpawnedEntity()))),
]);

// A right click.
const read = onRightClick(
  [when(hasEntityTag(clickedEntity(), "int-board"), send(player(), "You read the notices."))],
  { entity: "interaction" },
);

// A left click. There is no player() in a damage event: it is the attacker.
const knock = onDamage(
  [
    when(
      hasEntityTag(victim(), "int-board"),
      send(asPlayer(attacker()), fmt("You knock on the board, ", asPlayer(attacker()), ".")),
    ),
  ],
  { victim: "interaction" },
);

const change = command("intchange", null, [
  setInteraction(interactionTagged("int-board"), { width: 3, responsive: false }),
  setDisplay(displayTagged("int-text"), { glowing: false, glowColor: "team" }),
  send(player(), "intchange: done"),
]);

/** Values that cannot be used, and an entity that is no interaction. */
const edges = command("intedges", null, [
  setInteraction(interactionTagged("int-board"), {
    width: localVar("unset"),
    height: dividedBy(-1, 0),
    tag: localVar("unset"),
  }),
  spawnEntity("villager", at(3, 0, 3)),
  set(localList("both"), interactionsTagged("int-board")),
  set(localVar("villager"), lastSpawnedEntity()),
  setInteraction(localVar("villager"), { tag: "int-villager" }),
  removeInteraction(localVar("villager")),
  removeInteraction(localVar("unset")),
  setInteraction(localList("both"), { tag: "int-list" }),
  send(player(), "intedges: done"),
]);

const clear = command("intclear", null, [
  removeInteraction(interactionsTagged("int-board")),
  wait(1, "ticks"),
  ifElse(
    isSet(interactionTagged("int-board")),
    [send(player(), "intclear: left")],
    [send(player(), "intclear: gone")],
  ),
]);

export const interactionsScript: Script = script(board, read, knock, change, edges, clear);
