import type { Script } from "../src/index.js";
import {
  addToInventory,
  amountOf,
  command,
  enderChestOf,
  fmt,
  item,
  itemCountIn,
  itemsIn,
  loopList,
  loopValue,
  openInventory,
  player,
  removeAllItems,
  script,
  send,
  setSlot,
  slotItem,
  typeOf,
  withAmount,
} from "../src/index.js";

// What a player keeps in the ender chest, core language: count it, list
// it, take from it and open it, without an ender chest nearby.
const chest = enderChestOf(player());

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
  // Armor and the off hand are items of a player as well.
  command("ecworn", null, [
    loopList(itemsIn(player()), [send(player(), fmt("worn: ", typeOf(loopValue())))]),
    send(player(), "ecworn: done"),
  ]),
);
