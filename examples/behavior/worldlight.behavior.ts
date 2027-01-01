import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineBehavior } from "../../src/behavior.js";
import { makeWorldVersion, worldUp } from "../../src/cli/world.js";
import { defineWorld } from "../../src/addons/world/index.js";
import { loadHistory } from "../../src/addons/world/migration.js";
import { findWorld } from "../../src/addons/world/region.js";
import { openLight } from "./anvil.js";

// Light that a world migration changes (engine-only), where nobody is.
// The server works light out on another thread, and a chunk let go of
// before that is done stays as dark, or as bright, as it was: on disk, and
// for good. So the light in the saved files has to be right as soon as a
// migration is done, in both directions. What a block holds has to survive
// how the engine finds out that the light is done.
// samples: worldmap

const X = 3200;
const Y = -50;
const Z = 3200;
/** Blocks along one side: five chunks. */
const SIZE = 80;

/** The sources, and walls between them that make the light take longer. */
const sources: [x: number, y: number, z: number, block: string][] = [];
for (let x = 2; x < SIZE; x += 5) {
  for (let z = 2; z < SIZE; z += 5) {
    const [y, block] = (x + z) % 2 === 0 ? [0, "glowstone"] : [6, "lantern"];
    sources.push([X + x, Y + y, Z + z, block as string]);
  }
}

/** A furnace in a chunk of its own, which the second Ver. only lights. */
const FURNACE = [X + 200, Y, Z + 200] as const;
let furnaceLit = false;

const definition = defineWorld({
  draw(canvas) {
    for (let i = 0; i < SIZE; i++) {
      for (let j = 0; j < SIZE; j += 5) {
        canvas.set(X + i, Y + 3, Z + j, "stone");
        canvas.set(X + j, Y + 3, Z + i, "stone");
      }
    }
    for (const [x, y, z, block] of sources) canvas.set(x, y, z, block);
    canvas.set(...FURNACE, `furnace[lit=${furnaceLit}]`);
  },
});

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only feature; see header comment
  const { serverDir } = t;
  const dir = mkdtempSync(join(tmpdir(), "skript-ts-light-"));
  const { record } = findWorld(serverDir, "world");
  rmSync(record, { force: true });

  /** The saved light at every source, and right beside it, has to be this. */
  const expectLight = (when: string, at: number, beside: number): void => {
    const light = openLight(join(serverDir, "world"));
    const wrong = sources.filter(
      ([x, y, z]) => light(x, y, z) !== at || light(x + 1, y, z) !== beside,
    );
    if (wrong.length === 0) return;
    const [x, y, z] = wrong[0]!;
    throw new Error(
      `${when}: wrong light at ${wrong.length} of ${sources.length} sources, such as (${x}, ${y}, ${z}): ${light(x, y, z)}, and ${light(x + 1, y, z)} beside it, not ${at} and ${beside}`,
    );
  };

  const hasDiamonds = async (): Promise<boolean> => {
    const at = FURNACE.join(" ");
    await t.console(
      `execute if items block ${at} container.0 diamond[count=3] run summon marker ${at} {Tags:["kept"]}`,
    );
    const found = await t.entityCount("@e[type=marker,tag=kept]");
    await t.console("kill @e[type=marker,tag=kept]");
    return found > 0;
  };

  try {
    await makeWorldVersion(definition, dir, "灯り");
    furnaceLit = true;
    await makeWorldVersion(definition, dir, "かまど");
    const world = { serverDir, world: "world", history: loadHistory(dir) };
    await worldUp({ ...world, target: 1, fromScratch: true });
    try {
      expectLight("up", 15, 14);

      // The only block written in its chunk is one with contents: they stay,
      // and its light is saved, too.
      await t.console(`forceload add ${FURNACE[0]} ${FURNACE[2]}`);
      await t.waitUntil("diamonds in the furnace", async () => {
        await t.console(`item replace block ${FURNACE.join(" ")} container.0 with diamond 3`);
        return hasDiamonds();
      });
      await t.console(`forceload remove ${FURNACE[0]} ${FURNACE[2]}`);
      await worldUp({ ...world, target: 2 });
      const beside = openLight(join(serverDir, "world"))(FURNACE[0] + 1, Y, FURNACE[2]);
      if (beside !== 12) throw new Error(`the light beside the lit furnace is ${beside}, not 12`);
      await t.console(`forceload add ${FURNACE[0]} ${FURNACE[2]}`);
      await t.waitUntil("the diamonds are still there", hasDiamonds);
    } finally {
      // Also after a failure: blocks that are in place already are not
      // written again, so their light would stay wrong in the next run, too.
      await t.console(`forceload remove ${FURNACE[0]} ${FURNACE[2]}`);
      await worldUp({ ...world, target: 0 });
    }
    expectLight("back", 0, 0);
  } finally {
    furnaceLit = false;
    rmSync(record, { force: true });
    rmSync(dir, { recursive: true, force: true });
  }
});
