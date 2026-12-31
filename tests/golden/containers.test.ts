import { describe, expect, it } from "vitest";
import {
  broadcast,
  contentsOf,
  emit,
  emitIr,
  enderChestOf,
  fmt,
  giveItem,
  isEngineOnlyScript,
  item,
  itemCountIn,
  itemsIn,
  listVar,
  localVar,
  loopIndex,
  loopList,
  loopTimes,
  loopValue,
  onJoin,
  openInventory,
  player,
  script,
  set,
  setSlot,
  withContents,
} from "../../src/index.js";
import { bagsScript } from "../../examples/bags.js";
import { enderChestScript } from "../../examples/enderchest.js";
import { fixture } from "./fixture.js";

describe("containers", () => {
  it("ender chests and lists of items are core language", () => {
    const chest = enderChestOf(player());
    expect(
      emit(
        script(
          onJoin([
            broadcast(fmt(itemCountIn(chest, item("diamond")))),
            setSlot(chest, 3, item("stick")),
            openInventory(player(), chest),
            loopList(itemsIn(chest), [giveItem(player(), loopValue())]),
          ]),
        ),
      ),
    ).toBe(
      [
        "on join:",
        '    broadcast "%amount of diamond in player\'s ender chest%"',
        "    set slot 3 of player's ender chest to stick",
        "    open player's ender chest to player",
        "    loop items in player's ender chest:",
        "        give loop-value to player",
        "",
      ].join("\n"),
    );
  });

  it("the inside of an item is engine-only", () => {
    for (const [value, kind] of [
      [itemCountIn(contentsOf(item("bundle")), item("stick")), "contentsOf"],
      [withContents(item("bundle"), []), "withContents"],
      [withContents(item("bundle"), listVar("loot")), "withContents"],
      [withContents(item("bundle"), itemsIn(player())), "withContents"],
    ] as const) {
      const program = script(onJoin([broadcast(fmt(value))]));
      expect(isEngineOnlyScript(program)).toBe(true);
      expect(() => emit(program)).toThrow(`'${kind}' is an engine-only builtin`);
    }
    expect(withContents(item("bundle"), [item("stick")])).toMatchObject({
      kind: "withContents",
      base: { kind: "item", name: "bundle" },
      items: [{ kind: "item", name: "stick" }],
    });
    // @ts-expect-error the contents are a list, not an inventory to open
    openInventory(player(), contentsOf(item("bundle")));
  });

  it("the items of an inventory are for a loop without an index", () => {
    // @ts-expect-error a list is not an inventory: Skript cannot count in it
    itemCountIn(itemsIn(player()), item("diamond"));
    // @ts-expect-error and it does not fit into one variable
    set(localVar("all"), itemsIn(player()));
    // @ts-expect-error the contents are a list, and one item is none
    withContents(item("bundle"), item("stick"));
    const say = broadcast(fmt(loopIndex()));
    expect(() => loopList(itemsIn(player()), [loopTimes(2, [say])])).toThrow(
      "loopIndex() is not known in a loop over itemsIn()",
    );
    expect(() => loopList(itemsIn(player()), [loopList(listVar("loot"), [say])])).not.toThrow();
  });

  it("the sample programs", () => {
    expect(emit(enderChestScript)).toBe(fixture("enderchest.sk"));
    expect(JSON.parse(emitIr(bagsScript))).toEqual(JSON.parse(fixture("bags.ir.json")));
  });
});
