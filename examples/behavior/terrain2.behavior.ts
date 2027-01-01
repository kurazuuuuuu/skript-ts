import { defineBehavior } from "../../src/behavior.js";

// The height of the ground without counting leaves (engine-only).
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only; there is no .sk
  const bot = await t.connect("Terrain2Bot");
  try {
    const expectRun = async (command: string, ...expected: string[]): Promise<void> => {
      const mark = bot.messages.length;
      bot.chat(`/${command}`);
      const wanted = expected.map((e) => `terrain2 ${e}`);
      const deadline = Date.now() + 10_000;
      for (;;) {
        const seen = bot.messages.slice(mark).filter((m) => m.startsWith("terrain2 "));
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

    await t.console("tp Terrain2Bot 1500.5 -60 1500.5");
    await t.sleep(1500);
    await t.console("fill 1496 -60 1496 1510 -50 1510 air");
    await t.console("fill 1496 -64 1496 1510 -61 1510 stone");

    // Leaves on the ground: counted by surfaceY, passed over without them.
    await t.console("setblock 1504 -60 1500 oak_leaves strict");
    await t.console("setblock 1504 -59 1500 oak_leaves strict");
    await t.console("setblock 1504 -58 1500 oak_leaves strict");
    await expectRun("tr2height 1504 1500", "height: -57", "without leaves: -60");

    // Water still counts: only leaves are passed over.
    await t.console("setblock 1504 -60 1500 water strict");
    await t.console("fill 1504 -59 1500 1504 -58 1500 air strict");
    await expectRun("tr2height 1504 1500", "height: -59", "without leaves: -59");

    // Logs still count: only leaves are passed over.
    await t.console("setblock 1504 -60 1500 stone strict");
    await t.console("setblock 1504 -59 1500 oak_log strict");
    await expectRun("tr2height 1504 1500", "height: -58", "without leaves: -58");

    // Leaves over nothing: the bottom of the world, as an empty column.
    await t.console("fill 1506 -64 1500 1506 -61 1500 air strict");
    await t.console("setblock 1506 -60 1500 oak_leaves strict");
    await expectRun("tr2height 1506 1500", "height: -59", "without leaves: -64");

    await expectRun(
      "tr2nothing",
      "far without leaves: <none>",
      "no number: <none>",
      "no world: <none>",
    );
  } finally {
    bot.disconnect();
  }
});
