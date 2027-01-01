import {
  amountOf,
  broadcast,
  canHoldItem,
  command,
  currentInventoryOf,
  droppedItemEntity,
  fmt,
  hasItem,
  ifElse,
  item,
  itemOfEntity,
  localList,
  localVar,
  nameOf,
  num,
  onDrop,
  player,
  script,
  set,
  setItemAmount,
  str,
  toolOf,
  typeOf,
  withAmount,
  withName,
} from "../src/index.js";
import type { Script, Stmt } from "../src/index.js";

// Items with an amount or a name that is not what one expects, the same
// in both runtimes. Measured on Skript 2.17.1.
//
//   /ieamounts   amounts with a fraction and below 1
//   /ienames     a name that has no value
//   /ieair       (player) what holds air, and what an empty hand is
//   dropping an item says what fell
const say = (...parts: Parameters<typeof fmt>): Stmt => broadcast(fmt("ie ", ...parts));
const it = localVar("item");
const count = localVar("count");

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
  onDrop([say("dropped ", itemOfEntity(droppedItemEntity()), ", a ", typeOf(droppedItemEntity()))]),
);

export default itemEdgesScript;
