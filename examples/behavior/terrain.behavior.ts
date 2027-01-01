import { defineBehavior } from "../../src/behavior.js";

// The height of the ground and the biome, in both runtimes.
export default defineBehavior(async (t) => {
  const bot = await t.connect("TerrainBot");
  try {
    const expectRun = async (command: string, ...expected: string[]): Promise<void> => {
      const mark = bot.messages.length;
      bot.chat(`/${command}`);
      const wanted = expected.map((e) => `terrain ${e}`);
      const deadline = Date.now() + 10_000;
      for (;;) {
        const seen = bot.messages.slice(mark).filter((m) => m.startsWith("terrain "));
        if (seen.length >= wanted.length) {
          if (seen.join() !== wanted.join()) {
            throw new Error(`/${command}: expected ${wanted.join()}; saw ${seen.join()}`);
          }
          await t.passTicks(12); // pace commands
          return;
        }
        if (Date.now() > deadline) {
          throw new Error(`/${command}: expected ${wanted.join()}; saw ${seen.join()}`);
        }
        await t.sleep(50);
      }
    };
    /** Heights in the column of a block put on the ground: what stops movement counts. */
    const expectHeight = async (block: string, height: number): Promise<void> => {
      await t.console(`setblock 1404 -60 1400 ${block} strict`);
      await expectRun("trheight 1404 1400", `height: ${height}`, `height above: ${height + 3}`);
    };

    await t.console("tp TerrainBot 1400.5 -60 1400.5");
    await t.waitForLoaded(1396, 1396, 1410, 1410);
    await t.passTicks(30);
    await t.console("fill 1396 -60 1396 1410 -50 1410 air");
    await t.console("fill 1396 -64 1396 1410 -61 1410 stone");

    await expectHeight("air", -60);
    await expectHeight("oak_leaves", -59);
    await expectHeight("water", -59);
    await expectHeight("oak_slab", -59);
    await expectHeight("barrier", -59);
    await expectHeight("short_grass", -60);
    await expectHeight("torch", -60);
    await expectHeight("snow[layers=8]", -60);
    // A column with nothing in it gives the bottom of the world.
    await t.console("fill 1406 -64 1400 1406 -61 1400 air strict");
    await expectRun("trheight 1406.9 1400.9", "height: -64", "height above: -61");

    // Under a roof, the roof is the surface.
    await t.console("setblock 1400 -50 1400 glass");
    await expectRun("trtop", "top: -49");
    const { y } = bot.position();
    if (Math.abs(y - -49) > 0.01) throw new Error(`the bot stands at ${y}, not on the roof`);

    // Names are those of Skript, which calls some biomes otherwise than Minecraft.
    await t.console("fillbiome 1396 -64 1396 1410 -40 1410 desert");
    await expectRun("trbiome", "biome: desert", "biome at the block: desert", "dry: desert");
    await t.console("fillbiome 1396 -64 1396 1410 -40 1410 dark_forest");
    await expectRun(
      "trbiome",
      "biome: roofed forest",
      "biome at the block: roofed forest",
      "trees: roofed forest",
    );
    await t.console("fillbiome 1396 -64 1396 1410 -40 1410 plains");

    await expectRun("trfar", "far height: <none>", "far biome: plains", "far: not loaded");
    await expectRun(
      "trnothing",
      "no number: <none>",
      "no world: <none>",
      "no place: <none>",
      "no place's world: <none>",
      "beyond the edge: <none>",
    );
  } finally {
    bot.disconnect();
  }
});
