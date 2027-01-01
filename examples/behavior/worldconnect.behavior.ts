import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineBehavior } from "../../src/behavior.js";
import { makeWorldVersion, worldUp } from "../../src/cli/world.js";
import { defineWorld } from "../../src/addons/world/index.js";
import { loadHistory } from "../../src/addons/world/migration.js";
import { findWorld, readWorld } from "../../src/addons/world/region.js";

// `connect` of a world definition (engine-only), against the server: the
// same blocks stand twice, once written by a migration, which updates
// nothing, and once placed by /setblock, for which the server works out
// the states itself. Both have to be the same on disk, state for state,
// and so do the blocks outside the drawing that were there before. One
// of those that is another block by now is left alone. Going back leaves
// them all as they were.
// samples: worldmap

const X = 1300;
const Y = -60;
const Z = 1300;
/** The twin placed by hand is this far away. */
const TWIN = 24;

type Placed = readonly [x: number, y: number, z: number, block: string];

/** There before the migration; only the first three touch the drawing. */
const outside: readonly Placed[] = [
  [2, 0, -1, "oak_fence"],
  [3, 0, 0, "oak_fence"],
  [3, 0, 4, "cobblestone_wall"],
  [4, 0, 4, "cobblestone_wall"],
  [12, 0, 12, "oak_fence"],
];

/** Takes the place of the first one after the Ver. was made, and has to stay. */
const swapped: readonly Placed[] = [[2, 0, -1, "gold_block"]];

const drawn: readonly Placed[] = [
  // A row of fences with a corner, a full block, and one that does not join.
  [0, 0, 0, "oak_fence"],
  [1, 0, 0, "spruce_fence"],
  [2, 0, 0, "oak_fence"],
  [0, 0, 1, "oak_fence"],
  [1, 0, 1, "nether_brick_fence"],
  [0, 0, 2, "stone"],
  // Walls: a line, a crossing, what lies on top, and a gate in between.
  [0, 0, 4, "cobblestone_wall"],
  [1, 0, 4, "cobblestone_wall"],
  [2, 0, 4, "cobblestone_wall"],
  [1, 0, 5, "stone_brick_wall"],
  [1, 0, 3, "stone_brick_wall"],
  [1, 1, 4, "stone_slab[type=bottom]"],
  [2, 1, 4, "lantern"],
  [0, 1, 4, "cobblestone_wall"],
  [1, 0, 6, "oak_fence_gate[facing=north]"],
  [0, 0, 6, "cobblestone_wall"],
  [2, 0, 6, "cobblestone_wall"],
  // Panes and bars, also against a wall and a slab.
  [6, 0, 0, "glass_pane"],
  [7, 0, 0, "iron_bars"],
  [8, 0, 0, "cobblestone_wall"],
  [7, 0, 1, "red_stained_glass_pane"],
  [6, 0, 1, "stone_slab[type=double]"],
  // Stairs around an outer and an inner corner, and a fence at their back.
  [6, 0, 4, "oak_stairs[facing=east]"],
  [6, 0, 5, "oak_stairs[facing=east]"],
  [6, 0, 6, "oak_stairs[facing=north]"],
  [7, 0, 6, "stone_stairs[facing=north]"],
  [7, 0, 4, "oak_stairs[facing=south]"],
  [6, 0, 7, "oak_stairs[facing=east,half=top]"],
  [7, 0, 7, "oak_fence"],
  [7, 0, 5, "birch_fence"],
];

const must = (ok: boolean, what: string): void => {
  if (!ok) throw new Error(what);
};

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only features; see header comment
  const { serverDir } = t;
  const dir = mkdtempSync(join(tmpdir(), "skript-ts-connect-"));
  const bot = await t.connect("ConnectBot");
  const save = async (): Promise<ReturnType<typeof readWorld>> => {
    await t.console("save-all flush");
    await t.entityCount("@e[tag=never]"); // answered once the save is done
    return readWorld(findWorld(serverDir, "world").blocks);
  };
  const place = async (blocks: readonly Placed[], dx: number): Promise<void> => {
    for (const [x, y, z, block] of blocks) {
      await t.console(`setblock ${X + dx + x} ${Y + y} ${Z + z} minecraft:${block}`);
    }
  };
  const clear = (): Promise<void> =>
    t.console(
      `fill ${X - 2} ${Y} ${Z - 2} ${X + TWIN + 14} ${Y + 3} ${Z + 14} minecraft:air strict`,
    );
  const { record } = findWorld(serverDir, "world");
  rmSync(record, { force: true });

  try {
    await t.console(`tp ConnectBot ${X + 12} ${Y + 6} ${Z + 20}`);
    await t.sleep(1500);
    await clear();
    await place(outside, 0);
    await place(outside, TWIN);
    const before = await save();
    const found = outside.map(([x, y, z]) => before(X + x, Y + y, Z + z));

    const definition = defineWorld({
      connect: true,
      draw(canvas) {
        for (const [x, y, z, block] of drawn) canvas.set(X + x, Y + y, Z + z, block);
      },
    });
    const made = await makeWorldVersion(definition, dir, "つながる物", {
      serverDir,
      onConnect: (result) =>
        must(result?.outside.length === 3, `outside: ${JSON.stringify(result?.outside)}`),
    });
    must(made?.changed === drawn.length + 3, `${made?.changed} blocks change`);
    await place(swapped, 0);
    await place(swapped, TWIN);
    const history = loadHistory(dir);
    await worldUp({ serverDir, world: "world", history, fromScratch: true });
    await place(drawn, TWIN);

    const after = await save();
    for (const [x, y, z] of [...outside, ...drawn]) {
      const ours = after(X + x, Y + y, Z + z);
      const theirs = after(X + TWIN + x, Y + y, Z + z);
      must(ours === theirs, `(${x}, ${y}, ${z}) is ${ours}, where the server makes ${theirs}`);
    }

    // A second look finds nothing to do, and going back undoes it all.
    must(
      (await makeWorldVersion(definition, dir, "同じ", { serverDir })) === null,
      "the same drawing must make no Ver.",
    );
    await worldUp({ serverDir, world: "world", history, target: 0 });
    const back = await save();
    outside.forEach(([x, y, z], i) => {
      const block = back(X + x, Y + y, Z + z);
      const wanted = i === 0 ? "gold_block" : found[i];
      must(block === wanted, `(${x}, ${y}, ${z}) went back to ${block}, not ${wanted}`);
    });
  } finally {
    await clear();
    rmSync(record, { force: true });
    rmSync(dir, { recursive: true, force: true });
    bot.disconnect();
  }
});
