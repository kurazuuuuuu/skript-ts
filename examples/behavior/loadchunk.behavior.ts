import { defineBehavior } from "../../src/behavior.js";

// Chunks loaded in the background while the trigger waits (engine-only).
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only; there is no .sk
  const bot = await t.connect("LoadBot");
  try {
    const run = async (command: string, count: number): Promise<string[]> => {
      const mark = bot.messages.length;
      bot.chat(`/${command}`);
      const deadline = Date.now() + 20_000;
      for (;;) {
        const seen = bot.messages.slice(mark).filter((m) => m.startsWith("loadchunk: "));
        if (seen.length >= count) {
          await t.sleep(600); // pace commands
          return seen.map((m) => m.slice("loadchunk: ".length));
        }
        if (Date.now() > deadline) {
          throw new Error(`/${command}: expected ${count} answers; saw ${seen.join(" | ")}`);
        }
        await t.sleep(50);
      }
    };
    const expectRun = async (command: string, ...expected: string[]): Promise<void> => {
      const seen = await run(command, expected.length);
      if (seen.join() !== expected.join()) {
        throw new Error(`/${command}: expected ${expected.join()}; saw ${seen.join()}`);
      }
    };

    await expectRun("lcload", "spot is not loaded", "spot is loaded", "gold block");
    await expectRun("lcaround", "caller goes on", "prepared");
    await expectRun("lccorner", "corner is loaded");
    await expectRun("lcrow", "row is loaded");
    await expectRun("lcnowhere", "no place", "beyond the edge");

    // The server unloads a chunk some time after nothing keeps it any more.
    await expectRun("lckeep", "brief is loaded");
    const deadline = Date.now() + 60_000;
    while ((await run("lcbrief", 1))[0] !== "brief is not loaded") {
      if (Date.now() > deadline) throw new Error("the chunk is still loaded after a minute");
      await t.sleep(2000);
    }
    await expectRun("lclong", "long is loaded");
  } finally {
    bot.disconnect();
  }
});
