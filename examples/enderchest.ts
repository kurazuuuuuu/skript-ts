import type { Script } from "../src/index.js";
import {
  addToInventory,
  amountOf,
  command,
  deleteVar,
  enderChestOf,
  fmt,
  hasItem,
  item,
  itemCountIn,
  itemsIn,
  listAdd,
  listVar,
  loopList,
  loopValue,
  localVar,
  openInventory,
  player,
  removeAllItems,
  script,
  send,
  set,
  setSlot,
  slotItem,
  typeOf,
  when,
  withAmount,
} from "../src/index.js";

// What a player keeps in the ender chest, core language: count it, list
// it, take from it and open it, without an ender chest nearby.
const chest = enderChestOf(player());
const before = localVar("before");
const loot = listVar("ec_loot");

export const enderChestScript: Script = script(
  command("ecstat", null, [
    send(player(), fmt("diamonds in the chest: ", itemCountIn(chest, item("diamond")))),
    loopList(itemsIn(chest), [
      send(player(), fmt("in it: ", amountOf(loopValue()), " ", typeOf(loopValue()))),
    ]),
    send(player(), fmt("slot 4: ", typeOf(slotItem(chest, 4)))),
    send(player(), "ecstat: done"),
  ]),
  command("ectake", null, [
    removeAllItems(chest, item("diamond")),
    addToInventory(chest, withAmount(item("emerald"), 2)),
    setSlot(chest, 26, item("stick")),
    send(player(), "ectake: done"),
  ]),
  command("ecopen", null, [openInventory(player(), chest)]),
  // The loop looks at each slot when its turn comes, and the loop value is
  // what is in the slot now.
  command("ecedit", null, [
    loopList(itemsIn(chest), [
      set(before, loopValue()),
      setSlot(chest, 4, withAmount(item("gold ingot"), 9)),
      setSlot(chest, 6, item("air")),
      setSlot(chest, 12, item("emerald")),
      send(
        player(),
        fmt("edit: ", typeOf(before), " to ", amountOf(loopValue()), " ", typeOf(loopValue())),
      ),
    ]),
    send(player(), "ecedit: done"),
  ]),
  // A list variable with items in it is no inventory: there is nothing to count.
  command("ecloot", null, [
    deleteVar(loot),
    listAdd(loot, withAmount(item("diamond"), 5)),
    send(player(), fmt("slot count in a list: ", itemCountIn(loot, item("diamond")))),
    when(hasItem(loot, item("diamond")), send(player(), "slot: has a diamond")),
    send(player(), "ecloot: done"),
  ]),
  // Armor and the off hand are items of a player as well.
  command("ecworn", null, [
    loopList(itemsIn(player()), [send(player(), fmt("worn: ", typeOf(loopValue())))]),
    send(player(), "ecworn: done"),
  ]),
);
