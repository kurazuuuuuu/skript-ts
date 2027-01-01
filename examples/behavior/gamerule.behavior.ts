import { defineBehavior } from "../../src/behavior.js";

// Game rules read and written by name (engine-only), in the main world
// and in a named one, with the wrong-kind and unknown cases. The sandbox
// has only the main world loaded, so a second world's write is covered
// by the same code path as the named main world below, not separately.
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only; there is no .sk
  const bot = await t.connect("RuleBot");
  try {
    const expectRun = async (command: string, ...expected: string[]): Promise<void> => {
      const mark = bot.messages.length;
      bot.chat(`/${command}`);
      const wanted = expected.map((e) => `gamerule ${e}`);
      const deadline = Date.now() + 10_000;
      for (;;) {
        const seen = bot.messages.slice(mark).filter((m) => m.startsWith("gamerule "));
        if (seen.length >= wanted.length) {
          if (seen.join() !== wanted.join()) {
            throw new Error(`/${command}: expected ${wanted.join()}; saw ${seen.join()}`);
          }
          await t.sleep(600); // pace commands
          return;
        }
        if (Date.now() > deadline) {
          throw new Error(`/${command}: expected ${wanted.join()}; saw ${seen.join()}`);
        }
        await t.sleep(50);
      }
    };

    await t.console("gamerule advance_time true");
    await t.console("gamerule max_entity_cramming 24");
    await t.sleep(800);

    await expectRun(
      "grshow",
      "advance_time: true",
      "doDaylightCycle: true",
      "maxEntityCramming: 24",
      "unknown: <none>",
      "no world: <none>",
      "main world: true",
    );

    await expectRun(
      "grset",
      "advance_time: false",
      "doDaylightCycle: false",
      "maxEntityCramming: 7",
    );

    await expectRun(
      "grlegacy",
      "doDaylightCycle: true",
      "advance_time: true",
      "doDaylightCycle: false",
      "advance_time: false",
      "maxEntityCramming: 7",
    );

    await expectRun(
      "grlegacy2",
      "disableRaids: true",
      "raids: false",
      "disableRaids: false",
      "raids: true",
      "doFireTick: true",
      "fire_spread_radius_around_player: 3",
      "doFireTick: true",
      "fire_spread_radius_around_player: 128",
      "doFireTick: true",
      "fire_spread_radius_around_player: 128",
      "doFireTick: false",
      "fire_spread_radius_around_player: 0",
    );

    await expectRun("grwrite", "maxEntityCramming: 24", "advance_time: false", "unknown: <none>");
  } finally {
    // Back to the shared sandbox baseline (test-world sets advance_time
    // false once at start; doDaylightCycle is the same rule).
    await t.console("gamerule advance_time false");
    await t.console("gamerule max_entity_cramming 24");
    await t.console("gamerule fire_spread_radius_around_player 128");
    bot.disconnect();
  }
});
