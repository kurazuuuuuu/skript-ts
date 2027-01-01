import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { defineBehavior } from "../../src/behavior.js";
import {
  WorldRequestError,
  makeWorldVersion,
  readWorldState,
  requestWorld,
  runWorldCommand,
  worldUp,
} from "../../src/cli/world.js";
import { location, cuboid, sphere } from "../../src/index.js";
import { WorldCanvas, defineWorld } from "../../src/addons/world/index.js";
import {
  diffWorlds,
  replay,
  writeMigration,
  type Migration,
  type MigrationFile,
} from "../../src/addons/world/migration.js";
import example from "../worldmap.js";
import { openWorld, overworldDir, sameBlock } from "./anvil.js";

// World migrations (engine-only), end to end: make two Vers., go up,
// up, down and up again, and after each step compare every drawn cell
// with the region files on disk. Also: blocks outside the difference
// survive, nothing is said in chat, one migration runs at a time, and
// damaged or unrelated migrations are refused before a block changes.
// (An interrupted server is worldcrash.behavior.ts.)

const X = 1200;
const Z = 1200;
const Y = -60;

const ground = (canvas: WorldCanvas): void => {
  canvas.paint(
    cuboid(location(X - 20, Y - 1, Z - 20), location(X + 20, Y - 1, Z + 20)),
    "smooth stone",
  );
  canvas.set(X, Y, Z, "oak_stairs[facing=east,half=top]");
  canvas.set(X + 2, Y, Z, "chest[facing=west]");
  canvas.set(X + 4, Y, Z, "water");
  canvas.set(X + 6, Y + 5, Z, "gravel");
};
const first = defineWorld({ draw: ground });
const second = defineWorld({
  draw(canvas) {
    ground(canvas);
    canvas.set(X, Y, Z, "oak_stairs[facing=west,half=bottom]");
    canvas.set(X + 2, Y, Z, null); // no longer drawn: back to the base, air
    canvas.paint(sphere(location(X - 10, Y + 8, Z - 10), 5), "blue_stained_glass");
    canvas.set(X - 10, Y, Z, "stone_brick_slab[type=top,waterlogged=true]");
  },
});

const must = (ok: boolean, what: string): void => {
  if (!ok) throw new Error(what);
};

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only features; see header comment
  const { serverDir } = t;
  const worldDir = join(serverDir, "world");
  const record = join(overworldDir(worldDir), "skript-ts-world.json");
  const dir = mkdtempSync(join(tmpdir(), "skript-ts-world-"));
  const bot = await t.connect("WorldMapBot");
  // The sandbox world outlives a run; the Vers. of an earlier one do not matter.
  rmSync(record, { force: true });

  const up = (history: readonly MigrationFile[], target: number, budgetMs?: number) =>
    worldUp({
      serverDir,
      world: "world",
      history,
      target,
      ...(budgetMs !== undefined ? { budgetMs } : {}),
    });
  const refused = async (code: string, run: Promise<unknown>): Promise<void> => {
    const err = await run.then(
      () => null,
      (e: unknown) => e,
    );
    must(
      err instanceof WorldRequestError && err.code === code,
      `expected a refusal "${code}", got ${String(err)}`,
    );
  };
  /**
   * Every cell of the finished form is on disk, state for state; or, with
   * `instead`, that block is where something was drawn.
   */
  const matches = async (
    definition: typeof first,
    label: string,
    instead?: (y: number) => string,
  ): Promise<void> => {
    const canvas = new WorldCanvas(definition);
    await definition.draw(canvas);
    const saved = openWorld(worldDir);
    canvas.forEach((x, y, z, block) => {
      const actual = saved(x, y, z);
      const wanted = instead?.(y) ?? block;
      must(sameBlock(actual, wanted), `${label}: (${x}, ${y}, ${z}) is ${actual}, not ${wanted}`);
    });
  };
  const cleared = (): string => "air";
  /** The flat world as it was generated: grass, and nothing on it. */
  const untouched = (y: number): string => (y < Y ? "grass_block" : "air");

  try {
    // The samples talk about every hit a mob lands, on any player. With no
    // mobs around, whatever is said below was said by the migrations.
    await t.console("difficulty peaceful");
    const one = (await makeWorldVersion(first, dir, "一つ目")) as MigrationFile;
    const two = (await makeWorldVersion(second, dir, "二つ目")) as MigrationFile;
    must(one.version === 1 && two.version === 2, "Vers. must count up from 1");
    must((await makeWorldVersion(second, dir, "同じ")) === null, "no difference, no Ver.");
    const history = [one, two];

    // -- Up from nothing, then on to Ver.2. A failed run may have left its
    // blocks in the sandbox world, hence "from scratch". --
    await worldUp({ serverDir, world: "world", history, target: 1, fromScratch: true });
    await matches(first, "Ver.1");
    // A player's blocks: one far from any drawing, one on a drawn floor.
    // The bot stands there, so the chunks are loaded and in its view.
    await t.console(`tp WorldMapBot ${X + 15} ${Y} ${Z + 5}`);
    await t.sleep(1500);
    await t.console(`setblock ${X + 30} ${Y} ${Z} gold_block`);
    await t.console(`setblock ${X + 10} ${Y} ${Z + 10} diamond_block`);
    const chatBefore = bot.messages.length;
    await up(history, 2);
    await matches(second, "Ver.2");
    must(sameBlock(openWorld(worldDir)(X + 2, Y, Z), "air"), "an undrawn cell returns to the base");

    // -- Back, and forward again. --
    await up(history, 1);
    await matches(first, "back at Ver.1");
    must((await readWorldState(serverDir, "world")).version === 1, "the world must say Ver.1");
    // Where an update of the server to a newer Paper leaves the record.
    // On 1.21.11 overworldDir(worldDir) is worldDir itself, so this rename
    // is a no-op and the check below cannot see the engine move the file;
    // only Paper versions that keep the overworld in its own folder
    // (26.4.1) exercise the move.
    renameSync(record, join(worldDir, "skript-ts-world.json"));
    must((await readWorldState(serverDir, "world")).version === 1, "an update must keep the Ver.");
    await up(history, 2);
    await matches(second, "Ver.2 again");
    must((await up(history, 2)).steps.length === 0, "an applied Ver. is not applied twice");
    const saved = openWorld(worldDir);
    must(saved(X + 30, Y, Z) === "gold_block", "a block outside the drawing must survive");
    must(saved(X + 10, Y, Z + 10) === "diamond_block", "a block on the floor must survive");
    must(saved(X + 5, Y, Z) === "air", "placed water must not flow");
    must(saved(X + 6, Y + 5, Z) === "gravel", "placed gravel must not fall");
    // The world.ts sample broadcasts a heartbeat of its own in a full run.
    const said = bot.messages.slice(chatBefore).filter((m) => !m.startsWith("[world] heartbeat"));
    must(said.length === 0, `migrations must stay out of chat: ${said.join(" | ")}`);

    // -- Refusals. Each leaves the world at Ver.2. --
    const damaged = join(dir, "damaged");
    const apply = (patch: string, direction: "up" | "down") =>
      requestWorld(serverDir, { action: "apply", world: "world", direction }, { patch });
    const bytes = readFileSync(two.path);
    bytes[bytes.length - 20] = (bytes[bytes.length - 20] as number) ^ 1;
    writeFileSync(damaged, bytes);
    await refused("file", apply(damaged, "down"));
    writeFileSync(damaged, readFileSync(two.path).subarray(0, -10));
    await refused("file", apply(damaged, "down"));
    await refused("version", apply(two.path, "up"));
    await refused("version", apply(one.path, "down"));
    const otherDir = join(dir, "other");
    const other = (await makeWorldVersion(second, otherDir, "別の歴史")) as MigrationFile;
    await refused("version", apply(other.path, "down"));
    await refused("world", requestWorld(serverDir, { action: "status", world: "no_such_world" }));
    await refused(
      "version",
      requestWorld(serverDir, { action: "baseline", world: "world", version: 1, hash: one.hash }),
    );
    const badState = defineWorld({
      draw(canvas) {
        void second.draw(canvas);
        canvas.set(X, Y, Z, "oak_stairs[facing=sideways]");
      },
    });
    // make refuses it already; a file made for another server may still hold such a state.
    const problem = await makeWorldVersion(badState, dir, "ない状態").catch(String);
    must(String(problem).includes("facing must be one of"), `make must refuse: ${String(problem)}`);
    const drawn = new WorldCanvas();
    for (const migration of history) replay(drawn, migration);
    const badCanvas = new WorldCanvas();
    await badState.draw(badCanvas);
    const meta = { version: 3, name: "ない状態", parent: two.hash };
    const bad = writeMigration(dir, diffWorlds(drawn, badCanvas, meta) as Omit<Migration, "hash">);
    const stuck = up([...history, bad], 3);
    await refused("block", stuck);
    const advice = await stuck.catch(String);
    must(
      String(advice).includes("Ver.3 cannot be applied") && String(advice).includes(bad.path),
      `the way out must be named: ${String(advice)}`,
    );
    // The same refusal when an earlier run had begun it: part of it may be in the world.
    const before = readFileSync(record, "utf8");
    const pending = { version: 3, hash: bad.hash };
    writeFileSync(record, JSON.stringify({ version: 2, hash: two.hash, pending }));
    const resumed = String(await up([...history, bad], 3).catch(String));
    must(
      resumed.includes("Ver.3 cannot be finished") && !resumed.includes("none of it"),
      `a resumed Ver. must not claim to be untouched: ${resumed}`,
    );
    writeFileSync(record, before);
    rmSync(bad.path);
    await matches(second, "after refusals");

    // -- Unexpected errors end the migration too: the next request is
    // not "busy", and the Ver. record stays as it was. --
    const packed = (header: string, cells: readonly number[]): string => {
      const text = Buffer.from(header);
      const length = Buffer.alloc(4);
      length.writeUInt32BE(text.length);
      const body = gzipSync(Buffer.concat([length, text, Buffer.from(cells)]));
      const sum = createHash("sha256").update(body).digest();
      writeFileSync(damaged, Buffer.concat([Buffer.from("STSWLD1\n"), sum, body]));
      return damaged;
    };
    const kept = readFileSync(record, "utf8");
    // A StackOverflowError while decoding, off the main thread.
    await refused("file", apply(packed("[".repeat(1_000_000), []), "up"));
    // A section count of -1 would never count down to 0.
    const { version, parent } = two;
    const header = JSON.stringify({ version, parent, changed: 0, palette: [], pairs: [] });
    await refused("file", apply(packed(header, [1, 0, 0, 255, 255, 255, 255, 15]), "down"));
    must(readFileSync(record, "utf8") === kept, "a failure must not touch the Ver. record");
    // A NullPointerException in the checks, on the main thread.
    writeFileSync(record, '{"version":2}');
    await refused("internal", apply(two.path, "down"));
    must(readFileSync(record, "utf8") === '{"version":2}', "the record must stay as it was");
    writeFileSync(record, kept);
    await up(history, 1);
    await up(history, 2);
    await matches(second, "after unexpected errors");

    // -- A request that cannot be read, or not even deleted, is answered once. --
    const requests = join(serverDir, "plugins", "skript-ts", "world");
    writeFileSync(join(requests, "broken.request.json"), "{");
    mkdirSync(join(requests, "folder.request.json", "inner"), { recursive: true });
    await t.sleep(1500);
    const answers = ["broken", "folder"].map((id) => join(requests, `${id}.status.json`));
    const answered = answers.map((path) => readFileSync(path, "utf8"));
    must(
      answered.every((text) => (JSON.parse(text) as { code: string }).code === "request"),
      `unreadable requests must fail: ${answered.join(" | ")}`,
    );
    must(!existsSync(join(requests, "broken.request.json")), "a broken request must be removed");
    await t.sleep(1500);
    must(
      answers.every((path, i) => readFileSync(path, "utf8") === answered[i]),
      "an unreadable request must not be answered again and again",
    );
    rmSync(join(requests, "folder.request.json"), { recursive: true });
    for (const path of answers) rmSync(path);

    // -- One at a time. A large, slow migration, and a second request. --
    const large = defineWorld({
      draw(canvas) {
        void second.draw(canvas);
        canvas.paint(
          cuboid(location(X - 40, Y + 20, Z - 40), location(X + 39, Y + 59, Z + 39)),
          "glass",
        );
      },
    });
    const three = (await makeWorldVersion(large, dir, "大きい")) as MigrationFile;
    let settled = false;
    const running = up([...history, three], 3, 2).finally(() => {
      settled = true;
    });
    running.catch(() => {}); // reported by the awaits below
    for (;;) {
      if (settled) {
        await running;
        throw new Error("Ver.3 was done before it was seen under way");
      }
      if ((await readWorldState(serverDir, "world")).pending?.version === 3) break;
      await t.sleep(50);
    }
    await refused("busy", apply(two.path, "down"));
    await running;
    await matches(large, "Ver.3");

    // -- The sample definition, and leaving the world as it was found. --
    await up([...history, three], 0);
    for (const drawing of [first, second, large]) await matches(drawing, "Ver.0", cleared);
    const sampleDir = join(dir, "sample");
    const sample = (await makeWorldVersion(example, sampleDir, "基準")) as MigrationFile;
    // A new world: no record, and the ground as it was generated. An
    // earlier run may have left the drawing standing, or the hole that
    // going down leaves (an undrawn cell becomes air), so put the ground
    // back where the sample draws. The `up` then takes the survey path it
    // takes in a fresh world.
    rmSync(record);
    const sampleCanvas = new WorldCanvas(example);
    await example.draw(sampleCanvas);
    const bounds = {
      minX: Infinity,
      maxX: -Infinity,
      minY: Infinity,
      maxY: -Infinity,
      minZ: Infinity,
      maxZ: -Infinity,
    };
    sampleCanvas.forEach((x, y, z) => {
      bounds.minX = Math.min(bounds.minX, x);
      bounds.maxX = Math.max(bounds.maxX, x);
      bounds.minY = Math.min(bounds.minY, y);
      bounds.maxY = Math.max(bounds.maxY, y);
      bounds.minZ = Math.min(bounds.minZ, z);
      bounds.maxZ = Math.max(bounds.maxZ, z);
    });
    // /fill refuses unloaded positions, so force-load the drawing's chunks
    // first (the bot is not necessarily near them) and release them after.
    const { minX, maxX, minY, maxY, minZ, maxZ } = bounds;
    const layer = Y - 1; // the grass; the sample draws nothing below it
    must(minY === layer, `the sample now starts at y=${minY}: put that ground back as well`);
    const restore = async (): Promise<void> => {
      await t.console(`forceload add ${minX} ${minZ} ${maxX} ${maxZ}`);
      await t.sleep(500);
      await t.console(`fill ${minX} ${Y} ${minZ} ${maxX} ${maxY} ${maxZ} air`);
      await t.console(`fill ${minX} ${layer} ${minZ} ${maxX} ${layer} ${maxZ} grass_block`);
      await t.console(`forceload remove ${minX} ${minZ} ${maxX} ${maxZ}`);
      await t.console("save-all flush");
      // t.console does not check the result: look at the disk.
      const deadline = Date.now() + 15_000;
      for (;;) {
        const problem = await matches(example, "the ground", untouched).then(
          () => null,
          (err: unknown) => err,
        );
        if (problem === null) return;
        if (Date.now() >= deadline) throw problem;
        await t.sleep(200);
      }
    };
    await restore();
    await up([sample], 1);
    await matches(example, "sample on grass");
    await up([sample], 0);
    await matches(example, "back from the first Ver.", cleared);
    await up([sample], 1);
    await matches(example, "sample");

    // -- Baseline: a world that already looks like Ver.1 but has no record,
    // with a player's block in the drawing. Nothing is written. --
    rmSync(record);
    const drawnSample = new WorldCanvas(example);
    await example.draw(drawnSample);
    let spot: readonly [number, number, number] | undefined;
    drawnSample.forEach((x, y, z) => (spot ??= [x, y, z]));
    const [px, py, pz] = spot as readonly [number, number, number];
    await t.console(`forceload add ${px} ${pz}`);
    await t.sleep(500);
    await t.console(`setblock ${px} ${py} ${pz} gold_block`);
    await t.console("save-all flush");
    await t.sleep(1500);
    // Going up instead would undo the player's block, so it is refused.
    const stopped = up([sample], 1);
    await refused("built", stopped);
    const wayOut = String(await stopped.catch(String));
    must(
      wayOut.includes("world baseline") && wayOut.includes("--from-scratch"),
      `both ways out must be named: ${wayOut}`,
    );
    must(!existsSync(record), "a refused start must leave no record");
    must(openWorld(worldDir)(px, py, pz) === "gold_block", "a refused start must write nothing");
    const baseline = { action: "baseline", world: "world", version: 1, hash: sample.hash };
    const { world: recorded } = await requestWorld(serverDir, baseline);
    must(
      recorded?.version === 1 && recorded.hash === sample.hash && recorded.pending === undefined,
      `baseline must record Ver.1: ${JSON.stringify(recorded)}`,
    );
    must((await up([sample], 1)).steps.length === 0, "a baselined Ver. is not applied again");
    await t.console("save-all flush");
    await t.sleep(1500);
    must(openWorld(worldDir)(px, py, pz) === "gold_block", "baseline must not write blocks");
    rmSync(record);
    await worldUp({ serverDir, world: "world", history: [sample], fromScratch: true });
    await matches(example, "from scratch");
    // Through the command line, and on from there: back to Ver.0 below.
    rmSync(record);
    const code = await runWorldCommand(
      ["baseline", "Ver.1", "--file", "examples/worldmap.ts", "--dir", sampleDir].concat(
        "--server-dir",
        serverDir,
      ),
      process.cwd(),
    );
    const { version: from, hash } = await readWorldState(serverDir, "world");
    must(code === 0 && from === 1 && hash === sample.hash, `world baseline: Ver.${from}, ${hash}`);
    await t.console(`forceload remove ${px} ${pz}`);
    await up([sample], 0);
    await matches(example, "down from a baseline", cleared);
    await restore();
    must(readdirSync(requests).length === 0, "files left");
  } finally {
    bot.disconnect();
    await t.console("difficulty easy");
    rmSync(record, { force: true });
    rmSync(dir, { recursive: true, force: true });
  }
});
