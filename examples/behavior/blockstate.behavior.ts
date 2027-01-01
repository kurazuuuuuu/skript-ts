import { defineBehavior } from "../../src/behavior.js";

// Block states as text (engine-only): reading them back, writing
// them elsewhere, what the blocks around a write do with updates
// on and off, and the writes that change nothing.
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only; there is no .sk
  const name = "BlockStateBot";
  const bot = await t.connect(name);
  try {
    // Spawn protection (active once any operator exists, e.g. left by an
    // earlier suite) silently eats touches near spawn.
    await t.console(`op ${name}`);
    await t.console(`tp ${name} 3400.5 -60 3400.5`);
    await t.waitForLoaded(3396, 3396, 3424, 3410);
    await t.passTicks(30);
    await t.console("fill 3396 -61 3396 3424 -61 3408 stone");
    await t.console("fill 3396 -60 3396 3424 -55 3408 air");
    await t.console("kill @e[type=item]");

    const run = async (command: string, ...expected: string[]): Promise<number> => {
      const mark = bot.messages.length;
      const started = Date.now();
      bot.chat(`/${command}`);
      const deadline = Date.now() + 15_000;
      for (;;) {
        const seen = bot.messages.slice(mark).filter((m) => m.startsWith("blockstate: "));
        if (seen.length >= expected.length) {
          const wanted = expected.map((e) => `blockstate: ${e}`);
          if (seen.join() === wanted.join()) break;
          throw new Error(`/${command}: expected ${wanted.join()}; saw ${seen.join()}`);
        }
        if (Date.now() > deadline) throw new Error(`/${command}: no answer`);
        await t.sleep(50);
      }
      await t.passTicks(12); // let the blocks reach the bot
      return Date.now() - started;
    };
    const expectBlock = async (
      [x, y, z]: readonly [number, number, number],
      want: string | null,
    ): Promise<void> => {
      const deadline = Date.now() + 5_000;
      while (bot.blockNameAt(x, y, z) !== want) {
        if (Date.now() > deadline) {
          throw new Error(
            `block at ${x}, ${y}, ${z}: expected ${want}, got ${bot.blockNameAt(x, y, z)}`,
          );
        }
        await t.sleep(100);
      }
    };
    const set = (x: number, y: number, z: number, state: string): Promise<void> =>
      t.console(`setblock ${x} ${y} ${z} ${state}`);
    const clear = (x: number, y: number, z: number): Promise<void> => set(x, y, z, "air");

    // Reading a state back, axis and all.
    await set(3404, -59, 3400, "oak_log[axis=x]");
    await run("bsread", "minecraft:oak_log[axis=x]");
    await set(3404, -59, 3400, "oak_log");
    await run("bsread", "minecraft:oak_log[axis=y]");

    // Copying a state to another place: a log, leaves that keep
    // their water, and a crop on farmland.
    await set(3406, -59, 3400, "oak_log[axis=z]");
    await clear(3408, -59, 3400);
    await run("bscopy", "minecraft:oak_log[axis=z]");

    await set(3406, -59, 3400, "oak_leaves[persistent=true,waterlogged=true]");
    await clear(3408, -59, 3400);
    await run("bscopy", "minecraft:oak_leaves[distance=7,persistent=true,waterlogged=true]");

    await set(3406, -60, 3400, "farmland");
    await set(3408, -60, 3400, "farmland");
    await set(3406, -59, 3400, "wheat[age=5]");
    await clear(3408, -59, 3400);
    await run("bscopy", "minecraft:wheat[age=5]");

    // Written by hand: states left out take their defaults.
    await run("bsputlog", "minecraft:oak_log[axis=x]");
    await run("bsputplain", "minecraft:oak_log[axis=y]");
    await run("bsputwheat", "minecraft:wheat[age=3]");

    // Overwriting a container: what it holds disappears with it.
    await set(3404, -59, 3400, "chest");
    await t.console("item replace block 3404 -59 3400 container.0 with diamond 5");
    await t.console("kill @e[type=item]");
    await run("bsputlog", "minecraft:oak_log[axis=x]");
    await expectBlock([3404, -59, 3400], "oak_log");
    if (bot.countEntities("item") !== 0) throw new Error("the chest dropped its content");

    // An unknown block, an unknown state value, and no value at
    // all change nothing, and the script goes on.
    await set(3404, -59, 3400, "stone");
    await run("bsbad", "minecraft:stone", "survived");
    await run("bsbadprop", "minecraft:stone", "survived");
    await run("bsvoid", "minecraft:stone", "survived");

    // A place in a world that is not there.
    await run("bsnoworld", "nowhere=none", "survived");
    await expectBlock([3404, -59, 3400], "stone");

    // A torch with nothing under it hangs either way: the write
    // leaves the placed block unchecked (its neighbours are the
    // ones that react), until a neighbour changes.
    const TORCH: readonly [number, number, number] = [3412, -58, 3400];
    const touchNeighbour = async (): Promise<void> => {
      // The block under the torch, there and gone again: only the
      // change below it makes the server check its support.
      await set(3412, -59, 3400, "stone");
      await clear(3412, -59, 3400);
    };
    await t.console("fill 3412 -60 3400 3412 -58 3400 air");
    await run("bstorch", "torch=minecraft:torch");
    await expectBlock(TORCH, "torch");
    await touchNeighbour();
    await expectBlock(TORCH, null);
    await t.console("kill @e[type=item]");
    await run("bstorchstill", "torch=minecraft:torch");
    await expectBlock(TORCH, "torch");
    await touchNeighbour();
    await expectBlock(TORCH, null);
    await t.console("kill @e[type=item]");
    await run("bstorchstill", "torch=minecraft:torch");
    await expectBlock(TORCH, "torch");
    await run("bstorch", "torch=minecraft:torch");
    await expectBlock(TORCH, "torch");
    await touchNeighbour();
    await expectBlock(TORCH, null);
    await t.console("kill @e[type=item]");

    // A torch on stone stays.
    await clear(3414, -60, 3400);
    await run("bstorchok", "torch=minecraft:torch");
    await expectBlock([3414, -60, 3400], "torch");

    // A fence written plain between two fences, and a joined
    // fence's state copied to a place with nothing around it.
    const FENCE = "oak_fence[east=%s,north=false,south=false,waterlogged=false,west=%s]";
    await t.console("fill 3416 -60 3402 3420 -60 3402 air");
    await set(3416, -60, 3402, "oak_fence");
    await set(3418, -60, 3402, "oak_fence");
    await t.passTicks(12);
    await run(
      "bsfence",
      `left=minecraft:${FENCE.replace("%s", "true").replace("%s", "false")}`,
      `mid=minecraft:${FENCE.replace("%s", "true").replace("%s", "true")}`,
      `right=minecraft:${FENCE.replace("%s", "false").replace("%s", "true")}`,
    );
    await run("bsfencecopy", `dst=minecraft:${FENCE.replace("%s", "true").replace("%s", "false")}`);

    // Without updates the three stand as lone posts.
    await t.console("fill 3416 -60 3402 3420 -60 3402 air");
    await set(3416, -60, 3402, "oak_fence");
    await set(3418, -60, 3402, "oak_fence");
    await t.passTicks(12);
    await run(
      "bsfencestill",
      `left=minecraft:${FENCE.replace("%s", "false").replace("%s", "false")}`,
      `mid=minecraft:${FENCE.replace("%s", "false").replace("%s", "false")}`,
      `right=minecraft:${FENCE.replace("%s", "false").replace("%s", "false")}`,
    );

    // A door and a bed, written one half at a time.
    const DOOR_LOWER =
      "minecraft:oak_door[facing=east,half=lower,hinge=left,open=false,powered=false]";
    await t.console("fill 3422 -60 3404 3422 -59 3404 air");
    await run("bsdoor", `lower=${DOOR_LOWER}`, "upper=minecraft:air");
    await expectBlock([3422, -60, 3404], "oak_door");
    await expectBlock([3422, -59, 3404], null);
    await t.console("fill 3422 -60 3404 3422 -59 3404 air");
    await run("bsdoorstill", `lower=${DOOR_LOWER}`, "upper=minecraft:air");

    const BED_FOOT = "minecraft:red_bed[facing=east,occupied=false,part=foot]";
    await t.console("fill 3418 -60 3406 3419 -60 3406 air");
    await run("bsbed", `foot=${BED_FOOT}`, "head=minecraft:air");
    await expectBlock([3418, -60, 3406], "red_bed");
    await expectBlock([3419, -60, 3406], null);
    await t.console("fill 3418 -60 3406 3419 -60 3406 air");
    await run("bsbedstill", `foot=${BED_FOOT}`, "head=minecraft:air");

    // Chunks that are not loaded are reached anyway, as with
    // blockAt and setBlockAt: reading loads the chunk, and so
    // does writing into another one.
    await run("bsfar", "before not loaded", "minecraft:air", "after loaded");
    await run("bsfarput", "before not loaded", "after loaded", "minecraft:stone");

    // Ten thousand of each, timed here and read off the run log.
    await expectBlock([3404, -59, 3400], "stone");
    console.log(`blockstate: 10000 reads took ${await run("bsloopread", "read done")} ms`);
    console.log(
      `blockstate: 10000 writes without updates took ${await run("bsloopwrite", "wrote still")} ms`,
    );
    console.log(
      `blockstate: 10000 writes took ${await run("bsloopwritephysics", "wrote with updates")} ms`,
    );
  } finally {
    await t.console(`deop ${name}`);
    bot.disconnect();
    await t.console("fill 3396 -60 3396 3424 -55 3408 air");
    await t.console("fill 9200 -60 3400 9200 -60 3400 air");
    await t.console("fill 9312 -60 3400 9312 -60 3400 air");
    await t.console("kill @e[type=item]");
  }
});
