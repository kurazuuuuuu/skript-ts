/** What the types in src/ast.ts do not say: the values to try, and the kinds that cannot be tried. */
import type { Expr, Stmt } from "../../src/ast.js";
import {
  argument,
  arith,
  blockAt,
  bool,
  bossBar,
  chestInventory,
  clockTime,
  currentInventoryOf,
  dateFromUnix,
  floor,
  gameModeType,
  item,
  lastSpawnedEntity,
  location,
  locationOf,
  num,
  player,
  setAi,
  setCustomName,
  spawnEntity,
  str,
  teleport,
  timespan,
  toolOf,
  weatherType,
  withAmount,
  withEnchantment,
  withLore,
  withName,
  world,
} from "../../src/api.js";

export interface Sample {
  /** The name in reports. */
  name: string;
  /** The value itself; null for no value. */
  value: Expr | null;
  /** Statements that must run before `value` is read. */
  before?: readonly Stmt[];
  /** Not to be written straight into an expression, as it does not name the same thing each time. */
  onlyInVariable?: true;
}

const at = (x: number, z: number): Expr => location(x + 0.5, -60, z + 0.5);
const spawned = (type: string, x: number, name?: string): Pick<Sample, "value" | "before"> => ({
  value: lastSpawnedEntity(),
  before: [
    spawnEntity(type, at(x, 4) as never),
    ...(name === undefined ? [] : [setCustomName(lastSpawnedEntity(), str(name))]),
    setAi(lastSpawnedEntity(), false),
    // It may have taken a step already.
    teleport(lastSpawnedEntity(), at(x, 4) as never),
  ],
});

export const DROPPED_ITEM = "dropped item";

/** Every single value, in the order the reports number them. */
export const SAMPLES: readonly Sample[] = [
  { name: "none", value: null },
  { name: "0", value: num(0) },
  { name: "1", value: num(1) },
  { name: "3", value: num(3) },
  { name: "-2", value: num(-2) },
  { name: "2.5", value: num(2.5) },
  { name: "1/3", value: arith("/", num(1), num(3)) },
  { name: "1234567.125", value: num(1234567.125) },
  { name: "floor(3.7)", value: floor(num(3.7)) },
  { name: "1/0", value: arith("/", num(1), num(0)) },
  { name: "0/0", value: arith("/", num(0), num(0)) },
  { name: '""', value: str("") },
  { name: '"abc"', value: str("abc") },
  { name: '" Abc "', value: str(" Abc ") },
  { name: '"3"', value: str("3") },
  { name: '"true"', value: str("true") },
  { name: '"é😀"', value: str("é😀") },
  { name: '"&cred"', value: str("&cred") },
  { name: '"<red>x"', value: str("<red>x") },
  { name: '"a,b,A"', value: str("a,b,A") },
  { name: '"dirt"', value: str("dirt") },
  { name: '"creative"', value: str("creative") },
  { name: '"ParityBot"', value: str("ParityBot") },
  { name: "true", value: bool(true) },
  { name: "false", value: bool(false) },
  { name: "dirt", value: item("dirt") },
  { name: "diamond sword", value: item("diamond sword") },
  { name: "5 dirt", value: withAmount(item("dirt"), 5) },
  { name: "named sword", value: withName(item("diamond sword"), str("Blade")) },
  { name: "lored sword", value: withLore(item("diamond sword"), str("one"), str("two")) },
  { name: "sharp sword", value: withEnchantment(item("diamond sword"), "sharpness", 2) },
  { name: "air", value: item("air") },
  { name: "empty hand", value: toolOf(player()) },
  { name: "location", value: location(1.5, -59, 2.25) },
  { name: "location of player", value: locationOf(player()) },
  { name: "grass block", value: blockAt(location(0, -61, 0)) },
  { name: "chest block", value: blockAt(at(6, 6) as never) },
  { name: "air block", value: blockAt(location(0, -50, 0)) },
  { name: "world", value: world("world") },
  { name: "player", value: player() },
  { name: "offline player", value: argument(1) },
  { name: "zombie", ...spawned("zombie", 0, "Zed"), onlyInVariable: true },
  { name: "cow", ...spawned("cow", 2), onlyInVariable: true },
  { name: "villager", ...spawned("villager", 4), onlyInVariable: true },
  { name: "armor stand", ...spawned("armor stand", 6), onlyInVariable: true },
  // put into the variable by onDrop when the bot throws it (program.ts)
  { name: DROPPED_ITEM, value: null, onlyInVariable: true },
  // removed by the harness once it is in the variable
  { name: "removed pig", ...spawned("pig", 10), onlyInVariable: true },
  { name: "chest inventory", value: chestInventory(1, str("Box")) },
  { name: "player's inventory", value: currentInventoryOf(player()) },
  { name: "creative", value: gameModeType("creative") },
  { name: "rain", value: weatherType("rain") },
  { name: "13:00", value: clockTime("13:00") },
  { name: "90 seconds", value: timespan(90, "seconds") },
  { name: "1500 ticks", value: timespan(1500, "ticks") },
  { name: "date", value: dateFromUnix(1_700_000_000) },
  { name: "boss bar", value: bossBar({ title: str("Boss") }), onlyInVariable: true },
];

/** Lists, by the names of their entries. */
export const LISTS: readonly (readonly string[])[] = [
  [],
  ["3"],
  ["3", "1", "2.5"],
  ['" Abc "', '"abc"', '"3"'],
  ["3", '"abc"', "true"],
  ["5 dirt", "diamond sword"],
  ["player", "zombie", "cow"],
  ["location", "grass block"],
  ["90 seconds", "date"],
];

/** Values for the fields that take a plain text or number, by "kind.field". */
export const LITERALS: Readonly<Record<string, readonly (string | number)[]>> = {
  "attributeOf.attribute": ["max health", "movement speed", "attack damage"],
  "clockTime.text": ["0:00", "6:05", "23:59"],
  "enchantmentLevelOf.enchant": ["sharpness", "unbreaking"],
  "equipmentOf.slot": ["helmet", "chestplate", "leggings", "boots", "mainhand", "offhand"],
  "hasEntityTag.tag": ["parity"],
  "hasPermission.permission": ["minecraft.command.gamemode", "no.such.node"],
  "item.name": ["stone", "grass block", "oak planks", "3 dirt", "potion", "chest"],
  "itemWithEnchantment.enchant": ["sharpness"],
  "itemWithEnchantment.level": [1, 3],
  "number.value": [0, -0.5, 0.005, 0.1, 2.675, 1000000, 12345678.9, 1e15],
  "string.value": ["", "a", 'say "hi" 100%', "&aGreen", "<bold>b", "#ff0000", "a  b"],
  // No tableDef is loaded, so every lookup misses (no value) in
  // both runtimes; the defined-table reads are pinned by the
  // table behavior suite instead.
  "tableGet.name": ["parityprice"],
  "timespan.amount": [0, 1, 1.5, 90, 1000],
  "velocityComponentOf.axis": ["x", "y", "z"],
  "world.name": ["world", "no such world"],
};

/** How many arguments the functions of a `readonly Expr[]` field take. */
export const ARGUMENTS: Readonly<Record<string, readonly number[]>> = {
  "math:abs": [1],
  "math:ceil": [1],
  "math:floor": [1],
  "math:sqrt": [1],
  "math:round": [1, 2],
  "math:min": [1, 2],
  "math:max": [1, 2],
  itemWithLore: [1],
};

/**
 * Fields that keep one value while the others vary, because all
 * combinations of three fields and more would be too many.
 */
export const FIXED: Readonly<Record<string, string>> = {
  "chestInventory.title": '"abc"',
  "keyedBossBar.title": '"abc"',
  "locationAt.world": "world",
  "locationAt.yaw": "3",
  "locationAt.pitch": "-2",
  "locationAt.z": "3",
  "offsetLoc.dy": "2.5",
  "offsetLoc.dz": "3",
  "substring.to": "3",
  "surfaceY.world": "world",
};

/** Values that a field does not get, by "kind.field"; it gets no value in their place. */
export const OMITTED: Readonly<Record<string, readonly string[]>> = {
  // Rounding to millions of decimals keeps Skript busy for minutes.
  "math.args#2": ["1234567.125", "1/0"],
  // Billions of blocks away there is no world to compare.
  "relativeBlock.amount": ["1/0"],
};

/** Expressions that give a list; everything else is read as one value. */
export const PLURAL: ReadonlySet<string> = new Set([
  "displaysTagged",
  "enchantmentsOf",
  "interactionsTagged",
  "loreOf",
  "sortedList",
  "splitText",
]);

const SPAWNED = ["world", "zombie", "cow", "villager", "armor stand", DROPPED_ITEM, "removed pig"];

/**
 * Results that differ from call to call. Of these only the type and
 * whether there is a result are compared; with `values`, the results
 * for those values are not compared at all.
 */
export const VOLATILE: Readonly<Record<string, { why: string; values?: readonly string[] }>> = {
  chance: { why: "random", values: ["1/3"] },
  now: { why: "the time" },
  randomInteger: { why: "random" },
  randomNumber: { why: "random" },
  velocityComponentOf: { why: "a dropped item keeps falling", values: [DROPPED_ITEM] },
  uuidOf: { why: "random for the world and for whatever was spawned", values: SPAWNED },
};

const EVENT = "has a value only inside its event";
const PACK = "resolved by the build from a resource pack";

/**
 * Kinds this tool does not call, and why. Engine-only kinds are left out
 * by themselves (they have no .sk form).
 */
export const NOT_CALLED: Readonly<Record<string, string>> = {
  and: "lowered to nested if statements by the emitter; tests/golden covers it",
  or: "lowered to nested if statements by the emitter; tests/golden covers it",
  not: "tried with every other condition",
  argument: "the offline player among the values is one",
  attacker: EVENT,
  chatMessage: EVENT,
  clickedClickType: EVENT,
  clickedEntity: EVENT,
  clickedRawSlotIndex: EVENT,
  clickedSlotIndex: EVENT,
  customItem: PACK,
  damageAmount: EVENT,
  damageCause: EVENT,
  draggedSlots: EVENT,
  droppedItemEntity: EVENT,
  eventBlock: EVENT,
  eventBossBar: EVENT,
  eventCancelled: EVENT,
  eventEntity: EVENT,
  eventFishingState: EVENT,
  eventInventory: EVENT,
  eventItem: EVENT,
  eventLocation: EVENT,
  extCond: "every extension defines its own",
  extExpr: "every extension defines its own",
  fishingApproachAngle: EVENT,
  fishingBiteTime: EVENT,
  fishingHook: EVENT,
  fishingWaitTime: EVENT,
  fontCharOf: PACK,
  format: "every report is one, and form `text` puts each expression into one",
  functionCall: "the lists are passed through one",
  hookedEntity: EVENT,
  localVariable: "every value goes through one",
  localVariableList: "every list goes through one",
  loopIndex: "has a value only inside a loop",
  loopPlayer: "has a value only inside a loop",
  loopValue: "has a value only inside a loop",
  pastEventLocation: EVENT,
  smeltedItem: EVENT,
  variable: "every value is stored in one",
  variableList: "every list is stored in one",
  victim: EVENT,
};
