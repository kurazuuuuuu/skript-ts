import type { Script } from "../src/index.js";
import {
  add,
  listAdd,
  amountOf,
  command,
  contentsOf,
  deleteVar,
  equals,
  fmt,
  giveItem,
  hasItem,
  ifElse,
  item,
  itemCountIn,
  itemsIn,
  localList,
  localVar,
  loopList,
  loopRange,
  loopTimes,
  loopValue,
  not,
  player,
  script,
  send,
  set,
  setSlot,
  slotItem,
  typeOf,
  when,
  withAmount,
  withContents,
} from "../src/index.js";

// What players carry inside bundles and shulker boxes, engine-only: count
// it, so that nothing leaves unseen, take it out, and hand out full boxes.
const total = localVar("total");
const held = localVar("held");
const rest = localList("rest");

export const bagsScript: Script = script(
  // Diamonds in the pockets, in what is in the pockets, and in what is in that.
  command("bagcount", null, [
    set(total, itemCountIn(player(), item("diamond"))),
    loopList(itemsIn(player()), [
      set(held, loopValue()),
      add(total, itemCountIn(contentsOf(held), item("diamond"))),
      loopList(contentsOf(held), [
        add(total, itemCountIn(contentsOf(loopValue()), item("diamond"))),
      ]),
    ]),
    send(player(), fmt("diamonds: ", total)),
  ]),
  command("baglist", null, [
    loopList(contentsOf(slotItem(player(), 0)), [
      send(player(), fmt("inside: ", amountOf(loopValue()), " ", typeOf(loopValue()))),
    ]),
    ifElse(
      hasItem(contentsOf(slotItem(player(), 0)), withAmount(item("diamond"), 3)),
      [send(player(), "three diamonds")],
      [send(player(), "less than three diamonds")],
    ),
  ]),
  // Leave everything in the bag but the diamonds.
  command("bagtax", null, [
    loopRange(0, 40, [
      set(held, slotItem(player(), loopValue())),
      when(
        hasItem(contentsOf(held), item("diamond")),
        set(localVar("slot"), loopValue()),
        deleteVar(rest),
        loopList(contentsOf(held), [
          when(not(equals(typeOf(loopValue()), "diamond")), listAdd(rest, loopValue())),
        ]),
        setSlot(player(), localVar("slot"), withContents(held, rest)),
      ),
    ]),
    send(player(), "bagtax: done"),
  ]),
  command("bagempty", null, [
    setSlot(player(), 0, withContents(slotItem(player(), 0), [])),
    send(player(), "bagempty: done"),
  ]),
  command("bagkit", null, [
    giveItem(
      player(),
      withContents(item("shulker box"), [withAmount(item("diamond"), 5), item("stick")]),
    ),
    send(
      player(),
      fmt("stone with contents: ", typeOf(withContents(item("stone"), [item("stick")]))),
    ),
  ]),
  // More than a box has slots, and more than a player could put into a bundle.
  command("bagfull", null, [
    loopTimes(30, [listAdd(rest, withAmount(item("stone"), 64))]),
    send(
      player(),
      fmt(
        "inside: ",
        itemCountIn(contentsOf(withContents(item("shulker box"), rest)), item("stone")),
        " and ",
        itemCountIn(contentsOf(withContents(item("bundle"), rest)), item("stone")),
      ),
    ),
  ]),
);
