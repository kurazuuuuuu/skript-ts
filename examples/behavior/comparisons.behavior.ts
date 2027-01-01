import { defineBehavior } from "../../src/behavior.js";

// Comparisons whose result is not obvious, in both runtimes (see
// examples/comparisons.ts).
export default defineBehavior(async (t) => {
  const bot = await t.connect("CompareBot");
  const expectSaid = async (command: string, expected: Record<string, string>): Promise<void> => {
    const mark = bot.messages.length;
    bot.chat(command);
    const said = (): string[] =>
      bot.messages.slice(mark).flatMap((line) => /^cp (.*)$/.exec(line)?.[1] ?? []);
    const want = Object.entries(expected).map(([what, result]) => `${what}: ${result}`);
    for (let i = 0; i < 100 && said().length < want.length; i++) await t.sleep(50);
    if (said().join("\n") !== want.join("\n")) {
      throw new Error(`expected\n${want.join("\n")}\nbut it said\n${said().join("\n")}`);
    }
  };

  try {
    await t.console("op CompareBot");
    await t.console("clear CompareBot");
    await t.console("item replace entity CompareBot inventory.5 with stone 3");
    await bot.expectInventoryItem("stone");
    await expectSaid("/cpitems", {
      "five is one": "yes",
      "one is five": "no",
      "named is one": "yes",
      "one is named": "no",
      "one contains five": "yes",
      "five contains one": "no",
      "hand is air": "yes",
      "(five) contains one": "no",
      "(five) contains five": "yes",
      "(five) contains named": "no",
      "left without one": "0",
      "player contains stone": "yes",
      "player contains five": "no",
      "player contains dirt": "no",
    });
    await expectSaid("/cporder", {
      '"a" >= "A"': "yes",
      '"a" >= "b"': "no",
      '"a" > "A"': "no",
      "0.1 + 0.2 is 0.3": "yes",
      "0.1 + 0.2 > 0.3": "no",
      "(3, 1) > 0": "yes",
      "(3, 1) > 2": "no",
      "(3, 1) <= 3": "yes",
      "4 > (3, 1)": "yes",
      "(3, 1) is 3": "no",
      "(3, 1) is not 3": "yes",
      "(3, 3) is 3": "yes",
      "(3, 1) is itself": "yes",
      "(3, 1) >= (3, 3)": "no",
      "(3, 1) < (nothing)": "no",
      "(3, 1) contains (3, 3)": "yes",
      "(3, 3) contains (3, 1)": "no",
    });
    await expectSaid("/cpplaces", {
      "player is name": "yes",
      "player is other name": "no",
      "player is their place": "yes",
      "place is player": "yes",
      "cow is its place": "yes",
      "(player) contains name": "yes",
      "(player) contains place": "yes",
      "block is one item": "yes",
      "one item is block": "yes",
      "block is five items": "no",
      "five items are block": "no",
      "block is its place": "yes",
    });
  } finally {
    bot.disconnect();
  }
});
