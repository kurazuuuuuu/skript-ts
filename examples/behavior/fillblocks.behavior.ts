import { defineBehavior } from "../../src/behavior.js";

// Boxes filled in one step (engine-only): what is written, what the blocks
// around it do, the count, and the boxes that change nothing.
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only; there is no .sk
  const bot = await t.connect("FillBot");
  try {
    const run = async (command: string, ...expected: string[]): Promise<void> => {
      const mark = bot.messages.length;
      bot.chat(`/${command}`);
      const deadline = Date.now() + 10_000;
      for (;;) {
        const seen = bot.messages.slice(mark).filter((m) => m.startsWith("fillblocks: "));
        if (seen.length >= expected.length) {
          const wanted = expected.map((e) => `fillblocks: ${e}`);
          if (seen.join() === wanted.join()) break;
          throw new Error(`/${command}: expected ${wanted.join()}; saw ${seen.join()}`);
        }
        if (Date.now() > deadline) throw new Error(`/${command}: no answer`);
        await t.sleep(50);
      }
      await t.passTicks(12); // pace commands, and let the blocks reach the bot
    };
    const expectBlock = async (
      [x, y, z]: readonly [number, number, number],
      name: string | null,
    ): Promise<void> => {
      const deadline = Date.now() + 5_000;
      while (bot.blockNameAt(x, y, z) !== name) {
        if (Date.now() > deadline) {
          const actual = bot.blockNameAt(x, y, z);
          throw new Error(`block at ${x}, ${y}, ${z}: expected ${name}, got ${actual}`);
        }
        await t.sleep(100);
      }
    };

    await t.console("tp FillBot 1200.5 -60 1200.5");
    await t.waitForLoaded(1202, 1198, 1212, 1208);
    await t.passTicks(30);
    await t.console("fill 1202 -60 1198 1212 -40 1208 air");
    await t.console("fill 1210 -64 1200 1210 -61 1200 stone");
    await t.console("kill @e[type=item]");

    // Both corners belong to the box, and nothing beyond them.
    await run("fbbuild", "320");
    await expectBlock([1204, -60, 1200], "stone");
    await expectBlock([1207, -41, 1203], "stone");
    await expectBlock([1208, -60, 1200], null);
    await expectBlock([1204, -40, 1200], null);
    await run("fbbuild", "0"); // all of it is stone already

    // Without updates a torch stays where it was, even with nothing behind it.
    const TORCH = [1203, -58, 1201] as const;
    await t.console("setblock 1203 -58 1201 wall_torch[facing=west]");
    await expectBlock(TORCH, "wall_torch");
    await run("fbvanish", "320");
    await expectBlock([1204, -58, 1201], null);
    await expectBlock(TORCH, "wall_torch");

    // With updates it falls off.
    await run("fbbuild", "320");
    await run("fbclear", "320");
    await expectBlock(TORCH, null);
    await t.console("kill @e[type=item]");

    // A container disappears with what is in it.
    await t.console("setblock 1205 -60 1201 chest");
    await t.console("item replace block 1205 -60 1201 container.0 with diamond 5");
    await t.console(
      'setblock 1206 -60 1201 furnace{RecipesUsed:{"minecraft:iron_ingot_from_smelting_raw_iron":64}}',
    );
    await run("fbbuild", "320");
    await expectBlock([1205, -60, 1201], "stone");
    if (bot.countEntities("item") !== 0) throw new Error("the chest dropped its content");
    if (bot.countEntities("experience_orb") !== 0)
      throw new Error("the furnace dropped experience");

    await run("fbcollapse", "16"); // the lowest layer, filled last
    await expectBlock([1204, -41, 1200], null);
    await expectBlock([1204, -60, 1200], null);

    // The same block in another state is written anew.
    await run("fbstairs", "4");
    await t.console("setblock 1205 -60 1206 oak_stairs[facing=south]");
    await run("fbstairs", "1");

    // What a block has from its neighbours is no change, and is kept.
    const expectJoined = async (): Promise<void> => {
      const mark = bot.messages.length;
      await t.console(
        'execute if block 1205 -60 1208 oak_fence[east=true,west=true,waterlogged=false] run tellraw FillBot "joined"',
      );
      await t.passTicks(12);
      if (!bot.messages.slice(mark).includes("joined")) throw new Error("the fence stands alone");
    };
    await run("fbfence", "4");
    await expectJoined();
    await run("fbfence", "0");
    await run("fbpost", "0");
    await expectJoined();
    await t.console(
      "setblock 1205 -60 1208 oak_fence[east=true,west=true,waterlogged=true] strict",
    );
    await run("fbpost", "1");
    await expectJoined();
    await run("fbwall", "4");
    await run("fbwall", "0");
    // The wire is lit by the block at its end.
    await run("fbwire", "4");
    await t.console("setblock 1203 -60 1204 redstone_block");
    await run("fbwire", "0");
    await t.console("fill 1203 -60 1204 1207 -60 1204 air");

    await run("fbdeep", "4");
    await expectBlock([1210, -61, 1200], "glass");

    await run("fbbig", "0");
    await run("fbbigreact", "0");
    await run("fbfar", "0", "still not loaded");
    // Blocks that react would look into the next chunk, and load it.
    await t.console("forceload add 9600 1208");
    await t.waitForLoaded(9600, 1208); // so the two chunks around it are there, too
    await t.console("setblock 9647 -60 1208 air"); // from an earlier run
    await run("fbedge", "loaded", "0", "1", "still not loaded");
    await t.console("forceload remove 9600 1208");
    await run("fbbeyond", "0", "0");
    await run("fbitem", "0");
    await expectBlock([1204, -60, 1200], null);
  } finally {
    bot.disconnect();
  }
});
