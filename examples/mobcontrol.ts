import type { Expr, LocationExpr, Script } from "../src/index.js";
import {
  addEntityTag,
  and,
  command,
  distanceBetween,
  executeConsoleCommand,
  fmt,
  greaterThan,
  healthOf,
  isSet,
  lastSpawnedEntity,
  lessThan,
  localVar,
  location,
  lookAt,
  loopTimes,
  memoryVar,
  minus,
  moveTo,
  not,
  player,
  plus,
  script,
  send,
  set,
  setAi,
  setNoDamageTicks,
  setTargetOf,
  spawnEntity,
  type Stmt,
  str,
  wait,
  when,
} from "../src/index.js";

// Steering mobs: where a guard looks and walks, whom it attacks, and how
// long something cannot be hurt again. All of it runs under Skript and
// under the engine. The behavior suite plays it in a small pen.

const POST = location(900.5, -60, 900.5);
const GATE = location(900.5, -60, 908.5);
const SKY = location(910.5, -50, 900.5);

// Entities cannot be saved, so these are lost with a restart.
const guard = memoryVar("mobcontrol.guard");
const cow = memoryVar("mobcontrol.cow");
const other = memoryVar("mobcontrol.other");
const far = memoryVar("mobcontrol.far");

/** Remember the mob that was just spawned. */
const keep = (as: typeof guard, tag: string): Stmt[] => [
  addEntityTag(lastSpawnedEntity(), tag),
  set(as, lastSpawnedEntity()),
];

/** A cow that stays where it is, known as `tag` to the server's commands. */
const cowAt = (place: LocationExpr, tag: string, as: typeof cow): Stmt[] => [
  spawnEntity("cow", place),
  setAi(lastSpawnedEntity(), false),
  ...keep(as, tag),
];

const spawnGuard = command("mcspawn", null, [
  spawnEntity("husk", POST),
  ...keep(guard, "mc-guard"),
  ...cowAt(location(903.5, -60, 900.5), "mc-cow", cow),
  ...cowAt(location(897.5, -60, 900.5), "mc-other", other),
  send(player(), "mcspawn: done"),
]);

const spawnFar = command("mcfar", null, [
  ...cowAt(location(1300.5, -60, 900.5), "mc-far", far),
  send(player(), "mcfar: done"),
]);

/** One look lasts five seconds; the messages mark four and seven seconds. */
const look = command("mclook", null, [
  lookAt(guard, SKY),
  lookAt(cow, SKY), // without AI it does not turn
  wait(80, "ticks"),
  send(player(), "mclook: 80 ticks"),
  wait(60, "ticks"),
  send(player(), "mclook: 140 ticks"),
]);

/** Called again in time, the look goes on; it follows an entity by itself. */
const watch = command("mcwatch", null, [
  loopTimes(2, [lookAt(guard, cow), wait(80, "ticks")]),
  send(player(), "mcwatch: done"),
]);

const turn = command("mcturn", null, [
  lookAt(player(), location(910.5, -60, 900.5)), // a player turns at once
  send(player(), "mcturn: done"),
]);

/**
 * Walk to a place for as long as it takes. A mob's own wishes may end a
 * walk early, so a script that needs it there says so again.
 */
const walk = (to: LocationExpr, speed: Expr): Stmt[] => [
  loopTimes(15, [
    when(
      greaterThan(distanceBetween(guard, to), 1.5),
      moveTo(guard, to, speed),
      wait(1, "seconds"),
    ),
  ]),
];
// A speed without a value is 1.
const go = command("mcgo", null, [...walk(GATE, localVar("unset")), send(player(), "mcgo: done")]);

/** The last target counts, and with null there is none. */
const attack = command("mcattack", null, [
  setTargetOf(guard, cow),
  setTargetOf(guard, other),
  send(player(), "mcattack: done"),
]);
const peace = command("mcpeace", null, [
  setTargetOf(guard, cow),
  setTargetOf(guard, null),
  send(player(), "mcpeace: done"),
]);

/** Hits of one point, half a heart each, and the cow's hearts after them. */
const hit = executeConsoleCommand("damage @e[tag=mc-cow,limit=1] 1 minecraft:generic");
const hits = command("mchits", null, [
  hit,
  wait(2, "ticks"),
  hit, // too soon after the first
  wait(2, "ticks"),
  set(localVar("soon"), healthOf(cow)),
  setNoDamageTicks(cow, 0),
  hit, // counts again
  wait(2, "ticks"),
  set(localVar("open"), healthOf(cow)),
  set(localVar("ticks"), 10.6), // 10, and more than 10 would be too soon
  setNoDamageTicks(cow, localVar("ticks")),
  hit,
  wait(2, "ticks"),
  set(localVar("ten"), healthOf(cow)),
  setNoDamageTicks(cow, 40),
  wait(15, "ticks"),
  hit, // would count without the line above
  wait(2, "ticks"),
  set(localVar("rest"), healthOf(cow)),
  setNoDamageTicks(cow, localVar("unset")), // 0
  hit,
  wait(2, "ticks"),
  send(
    player(),
    fmt(
      "mchits: ",
      localVar("soon"),
      " ",
      localVar("open"),
      " ",
      localVar("ten"),
      " ",
      localVar("rest"),
      " ",
      healthOf(cow),
    ),
  ),
]);

const distances = command("mcdistance", null, [
  set(localVar("one"), 1),
  when(lessThan(distanceBetween(cow, POST), 3.5), send(player(), "mcdistance: near")),
  when(
    not(isSet(distanceBetween(cow, localVar("unset")))),
    send(player(), "mcdistance: none to nothing"),
  ),
  send(
    player(),
    fmt(
      "mcdistance: ",
      distanceBetween(cow, POST),
      " ",
      distanceBetween(POST, GATE),
      " ",
      plus(distanceBetween(cow, other), localVar("one")),
      " ",
      minus(10, distanceBetween(cow, other)),
    ),
  ),
]);

/** What is not there, or no mob: nothing happens, and the script goes on. */
const nobody = command("mcnobody", null, [
  set(localVar("text"), str("guard")),
  ...[localVar("unset"), localVar("text"), player()].flatMap((who) => [
    moveTo(who, POST),
    setTargetOf(who, cow),
    setTargetOf(who, localVar("unset")),
    setTargetOf(who, null),
  ]),
  lookAt(localVar("unset"), POST),
  setNoDamageTicks(localVar("unset"), 40),
  lookAt(guard, localVar("unset")),
  moveTo(guard, localVar("unset")),
  setTargetOf(guard, cow),
  setTargetOf(guard, localVar("unset")), // the same as null
  send(player(), "mcnobody: done"),
]);

/** An entity in a variable whose chunk is unloaded, as the one and as the other side. */
const unloaded = command("mcunloaded", null, [
  lookAt(far, POST),
  moveTo(far, POST),
  setTargetOf(far, cow),
  setNoDamageTicks(far, 40),
  setTargetOf(guard, far),
  moveTo(guard, far),
  lookAt(guard, far),
  when(
    and(isSet(far), greaterThan(distanceBetween(far, POST), 399)),
    send(player(), fmt("mcunloaded: ", distanceBetween(far, POST))),
  ),
]);

export const mobcontrolScript: Script = script(
  spawnGuard,
  spawnFar,
  look,
  watch,
  turn,
  go,
  attack,
  peace,
  hits,
  distances,
  nobody,
  unloaded,
);
