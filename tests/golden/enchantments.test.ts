import { describe, expect, it } from "vitest";
import {
  addToSlot,
  broadcast,
  command,
  emit,
  fmt,
  item,
  localVar,
  num,
  withEnchantment,
  enchantItem,
  enchantSlot,
  enchantmentLevelOf,
  enchantmentsOf,
  player,
  script,
  set,
  str,
  withName,
} from "../../src/index.js";
import type { Expr } from "../../src/index.js";

describe("GUI slice 2: drags, slot add/remove, enchantments (phase 28)", () => {
  it("enchantment literals, the enchant effect and the reads", () => {
    expect(
      emit(
        script(
          command("x", null, [
            set(localVar("a"), withEnchantment(item("diamond sword"), "sharpness", 5)),
            set(
              localVar("b"),
              withEnchantment(withName(item("diamond sword"), str("X")), "sharpness", 5),
            ),
            enchantItem(localVar("a"), "unbreaking", 3),
            enchantSlot(player(), num(4), "power", 2),
            broadcast(
              fmt(
                enchantmentLevelOf(localVar("a"), "sharpness"),
                " ",
                enchantmentsOf(localVar("a")),
              ),
            ),
          ]),
        ),
      ),
    ).toBe(
      "command /x:\n" +
        "    trigger:\n" +
        "        set {_a} to diamond sword of sharpness 5\n" +
        // The enchantment suffix precedes the name suffix in
        // the original's literal order (probed); the reverse
        // order parses but evaluates to no value.
        '        set {_b} to diamond sword of sharpness 5 named "X"\n' +
        "        enchant {_a} with unbreaking 3\n" +
        "        enchant slot 4 of player with power 2\n" +
        '        broadcast "%sharpness level of {_a}% %enchantments of {_a}%"\n',
    );
  });

  it("build errors mirror the original's load errors", () => {
    // The number-as-item call is deliberately unbranded (widened
    // to a plain Expr): since the T1 rollout the item slot rejects
    // a NumExpr at the type level, and this case pins the emit-time
    // rejection for callers that bypass the types.
    expect(() =>
      emit(script(command("x", null, [addToSlot(player(), num(1), num(3) as Expr)]))),
    ).toThrow(/neither an item type nor an item stack/);
    expect(() =>
      emit(
        script(
          command("x", null, [set(localVar("a"), withEnchantment(localVar("a"), "sharpness", 5))]),
        ),
      ),
    ).toThrow(/item literal base/);
    expect(() =>
      emit(
        script(
          command("x", null, [set(localVar("a"), withEnchantment(item("stone"), "shrpness", 5))]),
        ),
      ),
    ).toThrow(/invalid enchantment name/);
    expect(() => enchantItem(localVar("a"), "sharpness", -1)).toThrow(RangeError);
    expect(() => enchantItem(localVar("a"), "sharpness", 2.5)).toThrow(RangeError);
  });
});
