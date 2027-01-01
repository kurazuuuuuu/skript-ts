import { defineBehavior } from "../../src/behavior.js";

// Amounts, names and air where a program gives something odd, in both
// runtimes (see examples/itemedges.ts).
export default defineBehavior(async (t) => {
  const bot = await t.connect("EdgeBot");
  const expectSaid = async (act: () => unknown, expected: string[]): Promise<void> => {
    const mark = bot.messages.length;
    await act();
    const said = (): string[] =>
      bot.messages.slice(mark).flatMap((line) => /^ie (.*)$/.exec(line)?.[1] ?? []);
    for (let i = 0; i < 100 && said().length < expected.length; i++) await t.sleep(50);
    if (said().join("\n") !== expected.join("\n")) {
      throw new Error(`expected\n${expected.join("\n")}\nbut it said\n${said().join("\n")}`);
    }
  };

  try {
    await t.console("op EdgeBot");
    await t.console("clear EdgeBot");
    await expectSaid(
      () => bot.chat("/ieamounts"),
      ["2.5 is 2", "0.9 is 0", "-3 is 0", "set to 2", "an empty list has 0"],
    );
    await expectSaid(() => bot.chat("/ienames"), ["still stone", "still Rock"]);
    await expectSaid(
      () => bot.chat("/ieair"),
      ["has no air", "has no hand", "holds dirt", "the crafting grid holds no dirt"],
    );
    await expectSaid(
      () => bot.chat("/ietypes"),
      [
        "type of item dirt",
        "type of sword diamond sword",
        "type of items dirt",
        ...["number", "text", "boolean", "location", "world", "date", "timespan"].map(
          (name) => `type of ${name} <none>`,
        ),
        "type of a type grass block",
      ],
    );
    await expectSaid(
      () => bot.chat("/iefull"),
      [
        "holds no stone",
        "holds air",
        "holds air kept",
        "model of stone 0",
        "model of nothing <none>",
      ],
    );
    await t.console("give EdgeBot emerald");
    await expectSaid(async () => {
      await bot.expectInventoryItem("emerald");
      await bot.tossItem("emerald");
    }, ["dropped emerald, a dropped item"]);
  } finally {
    bot.disconnect();
  }
});
