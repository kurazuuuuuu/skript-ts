import { describe, expect, it } from "vitest";
import {
  addToInventory,
  addToSlot,
  broadcast,
  canHoldItem,
  chestInventory,
  clickedClickType,
  clickedRawSlotIndex,
  clickedSlotIndex,
  closeInventory,
  command,
  currentInventoryOf,
  emit,
  eventInventory,
  eventItem,
  fmt,
  freeSpaceFor,
  hasItem,
  ifElse,
  isEngineOnlyScript,
  item,
  itemCountIn,
  listSize,
  localVar,
  loopList,
  loopValue,
  not,
  num,
  onInventoryClick,
  onInventoryDrag,
  draggedSlots,
  slotIndexOf,
  removeAllItems,
  removeFromInventory,
  removeItem,
  removeFromSlot,
  onInventoryClose,
  onJoin,
  openGui,
  openInventory,
  player,
  script,
  set,
  setSlot,
  slotItem,
  str,
  whileLoop,
  withAmount,
} from "../../src/index.js";
import { guiScript } from "../../examples/gui.js";
import { gui2Script } from "../../examples/gui2.js";
import { inventoryScript } from "../../examples/inventory.js";
import { giveoverflowScript } from "../../examples/giveoverflow.js";
import { invspaceScript } from "../../examples/invspace.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("gui", () => {
    expect(emit(guiScript)).toBe(fixture("gui.sk"));
  });
  it("inventory", () => {
    expect(emit(inventoryScript)).toBe(fixture("inventory.sk"));
  });
});

describe("items, inventories and GUIs (phase 17)", () => {
  it("inventory values and slot access", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("inv"), chestInventory(num(2), str("Box"))),
            set(localVar("plain"), chestInventory(num(1))),
            setSlot(localVar("inv"), num(4), item("emerald")),
            setSlot(currentInventoryOf(player()), num(0), slotItem(localVar("inv"), num(4))),
            setSlot(player(), num(9), item("stone")),
            openInventory(player(), localVar("inv")),
            closeInventory(player()),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {_inv} to chest inventory with 2 rows named "Box"\n' +
        "    set {_plain} to chest inventory with 1 rows\n" +
        "    set slot 4 of {_inv} to emerald\n" +
        "    set slot 0 of player's current inventory to slot 4 of {_inv}\n" +
        "    set slot 9 of player to stone\n" +
        "    open {_inv} to player\n" +
        "    close player's inventory\n",
    );
  });
  it("open GUI direct form, with and without a title", () => {
    expect(emit(script(onJoin([openGui(player(), num(3), str("Shop Menu"))])))).toBe(
      'on join:\n    open chest inventory with 3 rows named "Shop Menu" to player\n',
    );
    expect(emit(script(onJoin([openGui(player(), num(2))])))).toBe(
      "on join:\n    open chest inventory with 2 rows to player\n",
    );
  });
  it("inventory event headers and values", () => {
    const body = [broadcast(str("x"))];
    expect(emit(script(onInventoryClick(body)))).toBe('on inventory click:\n    broadcast "x"\n');
    expect(emit(script(onInventoryClose(body)))).toBe('on inventory close:\n    broadcast "x"\n');
    expect(
      emit(
        script(
          onInventoryClick([
            broadcast(
              fmt(
                "s=",
                clickedSlotIndex(),
                " r=",
                clickedRawSlotIndex(),
                " inv=",
                eventInventory(),
                " it=",
                eventItem(),
              ),
            ),
          ]),
        ),
      ),
    ).toBe(
      "on inventory click:\n" +
        '    broadcast "s=%index of event-slot% r=%raw index of event-slot% inv=%event-inventory% it=%event-item%"\n',
    );
  });
  it("the GUI sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(guiScript)).toBe(false);
  });
});

describe("GUI slice 2: drags, slot add/remove, enchantments (phase 28)", () => {
  it("gui2", () => {
    expect(emit(gui2Script)).toBe(fixture("gui2.sk"));
  });

  it("drag event header, slot loop and summary values", () => {
    expect(
      emit(
        script(
          onInventoryDrag([
            loopList(draggedSlots(), [broadcast(fmt("dragged ", slotIndexOf(loopValue())))]),
            broadcast(fmt("n=", listSize(draggedSlots()), " item=", eventItem())),
          ]),
        ),
      ),
    ).toBe(
      "on inventory drag:\n" +
        "    loop event-slots:\n" +
        '        broadcast "dragged %index of loop-value%"\n' +
        '    broadcast "n=%size of event-slots% item=%event-item%"\n',
    );
  });

  it("click type in click events", () => {
    expect(emit(script(onInventoryClick([broadcast(fmt("ct=", clickedClickType()))])))).toBe(
      'on inventory click:\n    broadcast "ct=%click type%"\n',
    );
  });

  it("slot and inventory add/remove forms", () => {
    expect(
      emit(
        script(
          command("x", null, [
            addToSlot(player(), num(3), withAmount(item("stone"), num(5))),
            removeFromSlot(player(), num(3), item("stone")),
            addToInventory(player(), item("stone")),
            removeFromInventory(player(), withAmount(item("stone"), num(2))),
          ]),
        ),
      ),
    ).toBe(
      "command /x:\n" +
        "    trigger:\n" +
        "        add 5 of stone to slot 3 of player\n" +
        "        remove stone from slot 3 of player\n" +
        "        add stone to player\n" +
        "        remove 2 of stone from player\n",
    );
  });

  it("the GUI slice 2 sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(gui2Script)).toBe(false);
    expect(isEngineOnlyScript(script(onInventoryDrag([broadcast(str("x"))])))).toBe(false);
  });
});

describe("inventory operations (feedback lane D)", () => {
  const y = [broadcast(str("y"))];
  const n = [broadcast(str("n"))];
  it("the core sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(inventoryScript)).toBe(false);
    expect(isEngineOnlyScript(giveoverflowScript)).toBe(false);
  });
  it("has emits for player and inventory targets, with the native negation", () => {
    expect(
      emit(script(onJoin([ifElse(hasItem(player(), withAmount(item("diamond"), num(3))), y, n)]))),
    ).toBe(
      'on join:\n    if player has 3 of diamond:\n        broadcast "y"\n    else:\n        broadcast "n"\n',
    );
    expect(
      emit(script(onJoin([ifElse(hasItem(currentInventoryOf(player()), item("diamond")), y)]))),
    ).toBe('on join:\n    if player\'s current inventory has diamond:\n        broadcast "y"\n');
    expect(emit(script(onJoin([ifElse(not(hasItem(player(), item("diamond"))), y)])))).toBe(
      'on join:\n    if player does not have diamond:\n        broadcast "y"\n',
    );
  });
  it("count emits in value position and inside strings", () => {
    expect(
      emit(script(onJoin([broadcast(fmt("n=", itemCountIn(player(), item("diamond"))))]))),
    ).toBe('on join:\n    broadcast "n=%amount of diamond in player%"\n');
  });
  it("remove and remove-all emit; remove-all rejects a counted pattern", () => {
    expect(emit(script(onJoin([removeItem(player(), withAmount(item("diamond"), num(2)))])))).toBe(
      "on join:\n    remove 2 of diamond from player\n",
    );
    expect(emit(script(onJoin([removeAllItems(player(), item("diamond"))])))).toBe(
      "on join:\n    remove all diamond from player\n",
    );
    expect(() => removeAllItems(player(), withAmount(item("diamond"), num(2)))).toThrow(RangeError);
  });
  it("can hold emits with the probed native negation, and both conditions head while loops", () => {
    expect(emit(script(onJoin([ifElse(canHoldItem(player(), item("diamond")), y, n)])))).toBe(
      'on join:\n    if player can hold diamond:\n        broadcast "y"\n    else:\n        broadcast "n"\n',
    );
    expect(emit(script(onJoin([ifElse(not(canHoldItem(player(), item("diamond"))), y)])))).toBe(
      'on join:\n    if player can\'t hold diamond:\n        broadcast "y"\n',
    );
    expect(
      emit(script(onJoin([whileLoop(hasItem(player(), item("diamond")), [broadcast(str("x"))])]))),
    ).toBe('on join:\n    while player has diamond:\n        broadcast "x"\n');
    expect(emit(script(onJoin([whileLoop(not(canHoldItem(player(), item("diamond"))), y)])))).toBe(
      'on join:\n    while player can\'t hold diamond:\n        broadcast "y"\n',
    );
  });
  it("freeSpaceFor is engine-only: no .sk form, IR only", () => {
    expect(isEngineOnlyScript(invspaceScript)).toBe(true);
    expect(() => emit(invspaceScript)).toThrow(/engine-only/);
    expect(() =>
      emit(script(onJoin([broadcast(fmt("s=", freeSpaceFor(player(), item("diamond"))))]))),
    ).toThrow(/engine-only/);
  });
});
