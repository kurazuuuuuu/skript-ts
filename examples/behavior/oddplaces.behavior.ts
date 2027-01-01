import { defineBehavior } from "../../src/behavior.js";

// Distances with a fraction or without a value, in both runtimes
// (see examples/oddplaces.ts).
export default defineBehavior(async (t) => {
  const bot = await t.connect("PlaceBot");
  const expectSaid = async (command: string, expected: string[]): Promise<void> => {
    const mark = bot.messages.length;
    bot.chat(command);
    const said = (): string[] =>
      bot.messages.slice(mark).flatMap((line) => /^op (.*)$/.exec(line)?.[1] ?? []);
    for (let i = 0; i < 100 && said().length < expected.length; i++) await t.sleep(50);
    if (said().join("\n") !== expected.join("\n")) {
      throw new Error(`expected\n${expected.join("\n")}\nbut it said\n${said().join("\n")}`);
    }
  };

  try {
    await t.console("op PlaceBot");
    await expectSaid("/opsteps", [
      "above feet 700.5 -57.5 620.5",
      "above block 700.5 -56.5 620.5",
      "east 700.5 -59.5 620.5",
      "west 698.5 -59.5 620.5",
    ]);
    await expectSaid("/opnothing", ["offset 700.5 -60 620.5"]);
  } finally {
    bot.disconnect();
  }
});
