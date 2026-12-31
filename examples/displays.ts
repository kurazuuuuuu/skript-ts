import type { LocationExpr, Script, TextExpr } from "../src/index.js";
import {
  and,
  animateDisplay,
  chunkLoaded,
  command,
  displaysTagged,
  displayTagged,
  dismountDisplay,
  dividedBy,
  equals,
  equipmentOf,
  every,
  fmt,
  ifElse,
  isSet,
  item,
  lastSpawnedEntity,
  localList,
  localVar,
  location,
  locationOf,
  loopList,
  loopValue,
  mountDisplay,
  not,
  offsetLocation,
  onQuit,
  player,
  removeDisplay,
  script,
  send,
  set,
  setDisplay,
  spawnBlockDisplay,
  spawnEntity,
  spawnItemDisplay,
  spawnTextDisplay,
  str,
  teleport,
  textOfDisplay,
  timespan,
  typeOf,
  uuidOf,
  wait,
  when,
} from "../src/index.js";

// Display entities: a sign, a block model, an item, their animation, and
// a name tag that follows a player. All of it runs under Skript and under
// the engine. The displays are found again by their tag, never kept in a
// variable: a variable loses them when the chunk unloads.

const at = (dx: number, dy: number, dz: number): LocationExpr =>
  offsetLocation(locationOf(player()), dx, dy, dz);

/** Every property a text display has. */
const sign = command("dspsign", null, [
  spawnTextDisplay(at(0, 2, 2), fmt("&6Shop\n&fHello ", player(), "!"), {
    tag: "dsp-sign",
    billboard: "center",
    yaw: 90,
    pitch: 10,
    scale: [1, 2, 3],
    translation: [0.5, 0, -1],
    rotation: { axis: "y", degrees: 90 },
    rightRotation: { axis: [1, 1, 0], degrees: 45 },
    brightness: { block: 15, sky: 3 },
    viewRange: 0.5,
    shadowRadius: 0.75,
    shadowStrength: 0.25,
    teleportDuration: 5,
    background: "#0A141E28",
    opacity: 128,
    textShadow: true,
    seeThrough: true,
    align: "left",
    lineWidth: 100,
    persistent: false,
  }),
  send(player(), "dspsign: done"),
]);

/** A turned stair and a sword, tagged as one group. */
const models = command("dspmodels", null, [
  spawnBlockDisplay(at(2, 0, 2), "oak_stairs[facing=east,half=top]", {
    tag: "dsp-model",
    translation: [-0.5, -0.5, -0.5],
    persistent: false,
  }),
  spawnItemDisplay(at(-2, 1, 2), item("diamond sword"), {
    tag: "dsp-model",
    itemTransform: "gui",
    scale: 0.5,
    persistent: false,
  }),
  // One statement changes the whole group.
  setDisplay(displaysTagged("dsp-model"), { viewRange: 2, brightness: { block: 7, sky: 7 } }),
  send(player(), "dspmodels: done"),
]);

/** Change the kinds' own properties; each display takes those it has. */
const change = command("dspchange", null, [
  set(localList("models"), displaysTagged("dsp-model")),
  setDisplay(localList("models"), {
    text: "nobody shows this",
    block: "minecraft:stone",
    item: equipmentOf(player(), "mainhand"),
    brightness: "world",
  }),
  loopList(localList("models"), [setDisplay(loopValue(), { scale: 2 })]),
  setDisplay(displayTagged("dsp-sign"), {
    text: fmt("Closed"),
    background: "transparent",
    textShadow: false,
    seeThrough: false,
    align: "right",
    billboard: "vertical",
  }),
  send(player(), fmt("dspchange: ", textOfDisplay(displayTagged("dsp-sign")))),
]);

/** Grow and turn over one second, and glide to another place meanwhile. */
const animate = command("dspanimate", null, [
  animateDisplay(displayTagged("dsp-sign"), {
    over: 20,
    scale: 4,
    rotation: { axis: "z", degrees: -90 },
    opacity: 255,
  }),
  setDisplay(displayTagged("dsp-sign"), { teleportDuration: timespan(1, "seconds") }),
  teleport(displayTagged("dsp-sign"), at(0, 3, 2)),
  send(player(), "dspanimate: done"),
]);

/** What unusable values do: a property keeps its value, or takes the nearest one allowed. */
const edges = command("dspedges", null, [
  setDisplay(displayTagged("dsp-sign"), {
    text: localVar("unset"),
    yaw: localVar("unset"),
    scale: [1, localVar("unset"), 1],
    rotation: { axis: "x", degrees: localVar("unset") },
    viewRange: localVar("unset"),
    teleportDuration: localVar("unset"),
    tag: localVar("unset"),
  }),
  set(localVar("big"), 1000),
  set(localVar("small"), -1000),
  setDisplay(displayTagged("dsp-sign"), {
    text: localVar("big"),
    teleportDuration: timespan(1, "hours"),
    pitch: localVar("big"),
    brightness: { block: localVar("big"), sky: localVar("small") },
    opacity: localVar("small"),
    lineWidth: localVar("small"),
    shadowRadius: localVar("small"),
  }),
  // A villager is no display: nothing below touches it.
  spawnEntity("villager", at(3, 0, 3)),
  setDisplay(lastSpawnedEntity(), { yaw: 45, tag: "dsp-villager" }),
  mountDisplay(lastSpawnedEntity(), player()),
  removeDisplay(lastSpawnedEntity()),
  removeDisplay(localVar("unset")),
  send(player(), "dspedges: done"),
]);

// What a calculation gone wrong gives, on what "dspedges" left.
const notFinite = command("dspnan", null, [
  set(localVar("nan"), dividedBy(0, 0)),
  set(localVar("infinite"), dividedBy(1, 0)),
  setDisplay(displayTagged("dsp-sign"), {
    scale: localVar("infinite"),
    pitch: localVar("nan"),
    viewRange: localVar("infinite"),
    shadowRadius: localVar("nan"),
    shadowStrength: localVar("infinite"),
    brightness: { block: localVar("nan"), sky: localVar("infinite") },
    opacity: localVar("nan"),
    lineWidth: localVar("infinite"),
  }),
  send(player(), "dspnan: done"),
]);

// The three kinds share one type.
const types = command("dsptypes", null, [
  set(localVar("sign"), displayTagged("dsp-sign")),
  send(player(), fmt("dsptypes: ", typeOf(localVar("sign")), ", ", localVar("sign"))),
  when(
    equals(typeOf(localVar("sign")), typeOf(lastSpawnedEntity())),
    send(player(), "dsptypes: same as an item display"),
  ),
  when(
    equals(fmt(typeOf(localVar("sign"))), str("display")),
    send(player(), "dsptypes: compared as text"),
  ),
  send(player(), "dsptypes: done"),
]);

const nameTag = (): TextExpr => fmt("dsp-name-", uuidOf(player()));

/** A second line over the player's head. It sits on the player, so the client moves it. */
const wear = command("dspwear", null, [
  removeDisplay(displaysTagged(nameTag())),
  spawnTextDisplay(player(), "&aLevel 5", {
    tag: nameTag(),
    billboard: "center",
    translation: [0, 0.4, 0],
    persistent: false,
  }),
  mountDisplay(lastSpawnedEntity(), player()),
  send(player(), "dspwear: done"),
]);

/** A teleport of the player takes the display along. */
const step = command("dspstep", null, [
  teleport(player(), location(698.5, -60, 706.5)),
  send(player(), "dspstep: done"),
]);

const takeOff = command("dsptakeoff", null, [
  dismountDisplay(displayTagged(nameTag())),
  send(player(), "dsptakeoff: done"),
]);

// Whoever leaves drops the display they wear, and it would stay there.
const quit = onQuit([removeDisplay(displaysTagged(nameTag()))]);

const clear = command("dspclear", null, [
  removeDisplay(displaysTagged("dsp-sign")),
  removeDisplay(displaysTagged("dsp-model")),
  wait(1, "ticks"),
  ifElse(
    isSet(displayTagged("dsp-sign")),
    [send(player(), "dspclear: left")],
    [send(player(), "dspclear: gone")],
  ),
]);

// A sign at a fixed place, there whenever somebody can see it. It is not
// saved, so it goes with its chunk and with a restart, and comes back
// here; a reload finds the old one. There is never a second one.
const BOARD = location(4000.5, -58, 4000.5);
const board = every(1, "seconds", [
  when(
    and(chunkLoaded(BOARD), not(isSet(displayTagged("dsp-board")))),
    spawnTextDisplay(BOARD, "Welcome", { tag: "dsp-board", persistent: false }),
  ),
]);

export const displaysScript: Script = script(
  sign,
  models,
  change,
  animate,
  edges,
  notFinite,
  types,
  wear,
  step,
  takeOff,
  quit,
  clear,
  board,
);
