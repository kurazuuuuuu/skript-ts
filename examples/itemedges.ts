import {
  amountOf,
  blockAt,
  bool,
  broadcast,
  canHoldItem,
  chestInventory,
  command,
  currentInventoryOf,
  customModelDataOf,
  droppedItemEntity,
  fmt,
  hasItem,
  ifElse,
  item,
  itemOfEntity,
  localList,
  localVar,
  location,
  nameOf,
  now,
  num,
  onDrop,
  player,
  script,
  set,
  setItemAmount,
  setSlot,
  str,
  timespan,
  toolOf,
  typeOf,
  withAmount,
  withName,
  world,
} from "../src/index.js";
import type { Expr, Script, Stmt } from "../src/index.js";

// Items with an amount or a name that is not what one expects, the same
// in both runtimes. Measured on Skript 2.17.1.
//
//   /ieamounts   amounts with a fraction and below 1
//   /ienames     a name that has no value
//   /ieair       (player) what holds air, and what an empty hand is
//   /ietypes     (player) what has a type, and what has none
//   /iefull      a full chest and air, and an item without a model
//   dropping an item says what fell
const say = (...parts: Parameters<typeof fmt>): Stmt => broadcast(fmt("ie ", ...parts));
const it = localVar("item");
const count = localVar("count");
const chest = localVar("chest");

/** The type of a value that is kept in a variable. */
const sayType = (name: string, value: Expr): Stmt[] => [
  set(it, value),
  say("type of ", name, " ", typeOf(it)),
];

const itemEdgesScript: Script = script(
  command("ieamounts", null, [
    ...[2.5, 0.9, -3].flatMap((amount) => [
      // Skript reads "2.5 of stone" only with the number in a variable.
      set(count, num(amount)),
      set(it, withAmount(item("stone"), count)),
      say(`${amount} is `, amountOf(it)),
    ]),
    set(it, withAmount(item("stone"), 4)),
    setItemAmount(it, num(2.9)),
    say("set to ", amountOf(it)),
    say("an empty list has ", amountOf(localList("nothing"))),
  ]),
  command("ienames", null, [
    say("still ", withName(item("stone"), localVar("nothing"))),
    set(it, withName(item("stone"), str("Rock"))),
    say("still ", nameOf(withName(it, localVar("nothing")))),
  ]),
  command("ieair", null, [
    ifElse(hasItem(player(), item("air")), [say("has air")], [say("has no air")]),
    ifElse(hasItem(player(), toolOf(player())), [say("has the hand")], [say("has no hand")]),
    ifElse(canHoldItem(player(), item("dirt")), [say("holds dirt")], [say("holds no dirt")]),
    ifElse(
      canHoldItem(currentInventoryOf(player()), item("dirt")),
      [say("the crafting grid holds dirt")],
      [say("the crafting grid holds no dirt")],
    ),
  ]),
  command("ietypes", null, [
    ...sayType("item", item("dirt")),
    ...sayType("sword", item("diamond sword")),
    ...sayType("items", withAmount(item("dirt"), 5)),
    ...sayType("number", num(3)),
    ...sayType("text", str("abc")),
    ...sayType("boolean", bool(true)),
    ...sayType("location", location(1, 2, 3)),
    ...sayType("world", world("world")),
    ...sayType("date", now()),
    ...sayType("timespan", timespan(3, "seconds")),
    set(it, typeOf(blockAt(location(0, -61, 0)))),
    say("type of a type ", typeOf(it)),
  ]),
  command("iefull", null, [
    set(chest, chestInventory(1)),
    ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((slot) =>
      setSlot(chest, slot, withAmount(item("stone"), 64)),
    ),
    ifElse(canHoldItem(chest, item("stone")), [say("holds stone")], [say("holds no stone")]),
    ifElse(canHoldItem(chest, item("air")), [say("holds air")], [say("holds no air")]),
    set(it, item("air")),
    ifElse(canHoldItem(chest, it), [say("holds air kept")], [say("holds no air kept")]),
    say("model of stone ", customModelDataOf(item("stone"))),
    say("model of nothing ", customModelDataOf(localVar("nothing"))),
  ]),
  onDrop([say("dropped ", itemOfEntity(droppedItemEntity()), ", a ", typeOf(droppedItemEntity()))]),
);

export default itemEdgesScript;
