import { describe, expect, it } from "vitest";
import {
  amountOf,
  broadcast,
  emit,
  eventInventory,
  eventItem,
  fmt,
  give,
  giveItem,
  item,
  localList,
  localVar,
  loreOf,
  nameOf,
  num,
  offHandToolOf,
  onBlockBreak,
  onJoin,
  player,
  script,
  set,
  setItemAmount,
  setItemLore,
  setItemName,
  str,
  toolOf,
  variable,
  withAmount,
  withLore,
  withName,
} from "../../src/index.js";
import { giveoverflowScript } from "../../examples/giveoverflow.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("giveoverflow", () => {
    expect(emit(giveoverflowScript)).toBe(fixture("giveoverflow.sk"));
  });
});

describe("gameplay events (phase 14)", () => {
  it("the player's tool in value position and interpolated", () => {
    expect(
      emit(
        script(
          onBlockBreak([
            set(variable("t"), toolOf(player())),
            broadcast(fmt("tool: ", toolOf(player()))),
          ]),
        ),
      ),
    ).toBe(
      "on block break:\n" +
        "    set {t} to tool of player\n" +
        '    broadcast "tool: %tool of player%"\n',
    );
  });
  it("the player's off-hand tool in value position and interpolated", () => {
    expect(
      emit(
        script(
          onBlockBreak([
            set(variable("t"), offHandToolOf(player())),
            broadcast(fmt("offhand: ", offHandToolOf(player()))),
          ]),
        ),
      ),
    ).toBe(
      "on block break:\n" +
        "    set {t} to offhand tool of player\n" +
        '    broadcast "offhand: %offhand tool of player%"\n',
    );
  });
});

describe("effects", () => {
  it("give with amount and item name", () => {
    expect(emit(script(onJoin([give(player(), "diamond sword", 2)])))).toBe(
      "on join:\n    give 2 diamond sword to player\n",
    );
  });
});

describe("items, inventories and GUIs (phase 17)", () => {
  it("item construction suffixes compose in value position", () => {
    expect(
      emit(
        script(
          onJoin([
            set(variable("a"), withName(item("diamond sword"), str("Gem Blade"))),
            set(variable("b"), withLore(item("diamond"), str("one"), str("two"), str("three"))),
            set(variable("c"), withAmount(item("stone"), num(3))),
            set(
              variable("d"),
              withAmount(
                withLore(withName(item("diamond sword"), str("Gem")), str("line")),
                num(2),
              ),
            ),
            set(variable("e"), withName(localVar("base"), variable("n"))),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {a} to diamond sword named "Gem Blade"\n' +
        '    set {b} to diamond with lore "one", "two" and "three"\n' +
        "    set {c} to 3 of stone\n" +
        '    set {d} to 2 of diamond sword named "Gem" with lore "line"\n' +
        "    set {e} to {_base} named {n}\n",
    );
  });
  it("meta statements rewrite the item a variable holds", () => {
    expect(
      emit(
        script(
          onJoin([
            setItemName(localVar("i"), str("Renamed")),
            setItemLore(localVar("i"), str("only line")),
            setItemAmount(localVar("i"), num(5)),
            giveItem(player(), localVar("i")),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set name of {_i} to "Renamed"\n' +
        '    set lore of {_i} to "only line"\n' +
        "    set amount of {_i} to 5\n" +
        "    give {_i} to player\n",
    );
  });
  it("name, lore and amount reads in value and string positions", () => {
    expect(
      emit(
        script(
          onJoin([
            set(variable("a"), nameOf(variable("i"))),
            set(localList("l"), loreOf(variable("i"))),
            set(variable("n"), amountOf(variable("i"))),
            broadcast(fmt("n=", nameOf(eventInventory()), " a=", amountOf(eventItem()))),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {a} to name of {i}\n" +
        "    set {_l::*} to lore of {i}\n" +
        "    set {n} to amount of {i}\n" +
        '    broadcast "n=%name of event-inventory% a=%amount of event-item%"\n',
    );
  });
  it("api guards: lore needs at least one line", () => {
    expect(() => withLore(item("stone"))).toThrow(RangeError);
    expect(() => setItemLore(localVar("i"))).toThrow(RangeError);
  });
});
