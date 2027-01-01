import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildProject } from "../src/cli/project.js";
import { makeWorldVersion, planSteps, refusalMessage, statusLines } from "../src/cli/world.js";
import {
  location,
  blockLine,
  cuboid,
  cylinder,
  item,
  locationOf,
  mixFill,
  noiseFill,
  player,
  sphere,
  uniformFill,
} from "../src/index.js";
import { WorldCanvas, defineWorld } from "../src/addons/world/index.js";
import { normalizeBlock } from "../src/addons/world/canvas.js";
import {
  decodeMigration,
  loadHistory,
  replay,
  type MigrationFile,
} from "../src/addons/world/migration.js";
import { noiseAt, seedOf, unitAt } from "../src/addons/world/pattern.js";

const cells = (canvas: WorldCanvas): Map<string, string> => {
  const out = new Map<string, string>();
  canvas.forEach((x, y, z, block) => out.set(`${x},${y},${z}`, block));
  return out;
};

describe("canvas fills pick what the engine's paint() picks", () => {
  // [seed, x, y, z, unit(hash), noise at scale 4, noise at scale 2.5],
  // printed by the engine's own Paint class.
  it.each([
    [0, 0, 0, 0, 0.09899374104691572, 0.09899374104691572, 0.09899374104691572],
    [0, -1, -64, -1, 0.9798501667379026, 0.5378746299570532, 0.7010037750660638],
    [7, 12345, 319, -98765, 0.9358210430216617, 0.6321842309779913, 0.5339909051357083],
    [-3, 1, 2, 3, 0.3457046081159245, 0.6572948783126137, 0.4629051563102593],
    [-3, -29999999, 70, 29999999, 0.9316548616635817, 0.6752295480271985, 0.6117368372039608],
    [
      9007199254740991, -29999999, 70, 29999999, 0.7751198538549786, 0.43342092884177774,
      0.6930990007544725,
    ],
    // Outside a long, the engine's cast stops at the ends of the range.
    [9.2e18, 1, 2, 3, 0.03236289817591298, 0.47291239911198585, 0.5897929933458615],
    [2 ** 63, 1, 2, 3, 0.6053493580312813, 0.5535300998134769, 0.5297178435954444],
    [1e20, 1, 2, 3, 0.6053493580312813, 0.5535300998134769, 0.5297178435954444],
    [-1e20, 1, 2, 3, 0.34764144261430197, 0.5660475644903111, 0.6748882523915809],
  ])("seed %d at (%d, %d, %d)", (seed, x, y, z, unit, noise4, noise25) => {
    expect(unitAt(seedOf(seed), x, y, z)).toBe(unit);
    expect(noiseAt(seedOf(seed), x, y, z, 4)).toBe(noise4);
    expect(noiseAt(seedOf(seed), x, y, z, 2.5)).toBe(noise25);
  });
});

describe("WorldCanvas", () => {
  it("draws the paint() shapes, corners in any order", () => {
    const canvas = new WorldCanvas();
    canvas.paint(
      cuboid(location(17, 1, -1), location(-1, 0, 1)),
      uniformFill(item("stone bricks")),
    );
    expect(cells(canvas).size).toBe(19 * 2 * 3);
    expect(canvas.get(-1, 0, 1)).toBe("stone_bricks");
    expect(canvas.get(-2, 0, 1)).toBeNull();

    const ball = new WorldCanvas();
    ball.paint(sphere(location(0, 0, 0), 1), "glass");
    expect(cells(ball).size).toBe(7);
    const tower = new WorldCanvas();
    tower.paint(cylinder(location(0, 0, 0), 1, 3), "glass");
    expect(cells(tower).size).toBe(15);
    const line = new WorldCanvas();
    line.paint(blockLine(location(0, 0, 0), location(4, 2, 0)), "glass");
    expect([...cells(line).keys()]).toEqual(["0,0,0", "1,1,0", "2,1,0", "3,2,0", "4,2,0"]);
  });

  it("restricts a paint with replace: a bare name matches any state, undrawn is the base", () => {
    const canvas = new WorldCanvas();
    canvas.set(0, 0, 0, "oak_stairs[facing=north]");
    canvas.set(1, 0, 0, "stone");
    const row = cuboid(location(0, 0, 0), location(2, 0, 0));
    canvas.paint(row, "gold block", { replace: "oak stairs" });
    canvas.paint(row, "glass", { replace: item("air") });
    expect([0, 1, 2].map((x) => canvas.get(x, 0, 0))).toEqual(["gold_block", "stone", "glass"]);

    // With states: only cells drawn with exactly the same ones.
    canvas.set(0, 0, 0, "oak_stairs[facing=north]");
    canvas.set(1, 0, 0, "oak_stairs[facing=north,half=top]");
    canvas.paint(row, "stone", { replace: "oak_stairs[facing=north]" });
    expect(canvas.get(0, 0, 0)).toBe("stone");
    expect(canvas.get(1, 0, 0)).toBe("oak_stairs[facing=north,half=top]");
  });

  it("spells a block one way, and keeps leaves from decaying", () => {
    expect(normalizeBlock("minecraft:Oak Stairs[ half=top, facing=north ]")).toBe(
      "oak_stairs[facing=north,half=top]",
    );
    expect(() => normalizeBlock("chest{Items:[]}")).toThrow(RangeError);
    const canvas = new WorldCanvas();
    canvas.set(0, 0, 0, "oak_leaves");
    canvas.set(1, 0, 0, "oak_leaves[persistent=false]");
    expect(canvas.get(0, 0, 0)).toBe("oak_leaves[persistent=true]");
    expect(canvas.get(1, 0, 0)).toBe("oak_leaves[persistent=false]");
  });

  it("refuses a height that no world can have", () => {
    for (const height of [
      [319, -64],
      [0.5, 10],
      [0, NaN],
      [-3000, 0],
      [0, 4000],
      [0],
    ] as unknown as [number, number][]) {
      expect(() => new WorldCanvas({ height })).toThrow(/invalid height/);
    }
    const tall = new WorldCanvas({ height: [-2032, 2031] });
    tall.set(0, -2032, 0, "stone");
    tall.set(0, 2031, 0, "glass");
    expect([-2032, 2031].map((y) => tall.get(0, y, 0))).toEqual(["stone", "glass"]);
  });

  it("refuses positions that are outside the world or not fixed", () => {
    const canvas = new WorldCanvas();
    expect(() => canvas.set(0, 320, 0, "stone")).toThrow(RangeError);
    expect(() => canvas.paint(cuboid(location(0, -65, 0), location(0, 0, 0)), "stone")).toThrow(
      RangeError,
    );
    expect(() => canvas.paint(sphere(locationOf(player()), 1), "stone")).toThrow(TypeError);
  });
});

describe("migrations", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "skript-ts-world-test-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const make = async (
    draw: (canvas: WorldCanvas) => void,
    name = "x",
    base?: (x: number, y: number, z: number) => string,
  ): Promise<MigrationFile | null> =>
    makeWorldVersion(defineWorld({ draw, ...(base ? { base } : {}) }), dir, name);

  it("replays to the finished form, across section borders and mixed fills", async () => {
    const draws: ((canvas: WorldCanvas) => void)[] = [
      (c) =>
        c.paint(
          cuboid(location(-20, -20, -20), location(20, 20, 20)),
          mixFill([
            [item("stone"), 2],
            [item("andesite"), 1],
          ]),
        ),
      (c) =>
        c.paint(
          cuboid(location(-20, -20, -20), location(40, 20, 20)),
          noiseFill(item("stone"), item("oak_stairs[facing=west]")),
        ),
    ];
    for (const draw of draws) await make(draw);
    const replayed = new WorldCanvas();
    for (const [i, migration] of loadHistory(dir).entries()) {
      replay(replayed, migration);
      const drawn = new WorldCanvas();
      (draws[i] as (typeof draws)[number])(drawn);
      expect(cells(replayed)).toEqual(cells(drawn));
    }
  });

  it("holds only the difference, and nothing when nothing changed", async () => {
    const floor = (c: WorldCanvas): void =>
      c.paint(cuboid(location(0, 0, 0), location(63, 0, 63)), "stone");
    expect((await make(floor))?.changed).toBe(64 * 64);
    expect(await make(floor)).toBeNull();
    const second = await make((c) => {
      floor(c);
      c.set(5, 0, 5, "gold_block");
    });
    expect(second).toMatchObject({ version: 2, changed: 1, palette: ["stone", "gold_block"] });
  });

  it("writes air that was drawn, and returns what is no longer drawn to the base", async () => {
    const base = (_x: number, y: number): string => (y < 0 ? "water" : "air");
    const first = await make(
      (c) => c.paint(cuboid(location(0, -1, 0), location(0, 1, 0)), "air"),
      "a",
      base,
    );
    expect(first?.changed).toBe(3);
    await make((c) => c.set(0, 1, 0, "stone"), "b", base);
    const world = new WorldCanvas();
    for (const migration of loadHistory(dir)) replay(world, migration);
    expect([-1, 0, 1].map((y) => world.get(0, y, 0))).toEqual(["water", "air", "stone"]);
    // Back at the base is a settled state, not a difference made anew each time.
    expect(await make((c) => c.set(0, 1, 0, "stone"), "c", base)).toBeNull();
  });

  it("makes no Ver. when a check fails or a block does not exist", async () => {
    const failing = defineWorld({
      draw: (c) => c.set(0, 0, 0, "ston"),
      checks: [
        () => ["the road is broken"],
        () => {
          throw new Error("the door is stuck");
        },
      ],
    });
    const run = makeWorldVersion(failing, dir, "x");
    await expect(run).rejects.toThrow(/ston[\s\S]*stone[\s\S]*road is broken[\s\S]*door is stuck/);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("refuses blocks the server would refuse", async () => {
    const draw = (...blocks: string[]) =>
      make((c) => blocks.forEach((block, x) => c.set(x, 0, 0, block)));
    await expect(draw("diamond_sword")).rejects.toThrow('"diamond_sword" is an item, not a block');
    await expect(draw("oak_stairs[facing=sideways]")).rejects.toThrow(
      "facing must be one of north, south, west, east",
    );
    await expect(draw("stone[facing=north]")).rejects.toThrow('stone has no state "facing"');
    await expect(draw("oak_log[axis=x,axis=y]")).rejects.toThrow("axis is given twice");
    expect(existsSync(dir) ? readdirSync(dir) : []).toEqual([]);
    const good = ["water[level=3]", "oak_leaves", "chest[facing=west,type=left]", "cave air"];
    expect(await draw(...good)).toMatchObject({ version: 1, changed: 4 });
  });

  it("checks the block names in replace", async () => {
    const run = make((c) =>
      c.paint(cuboid(location(0, 0, 0), location(1, 0, 0)), item("glass"), { replace: "ston" }),
    );
    await expect(run).rejects.toThrow(/ston.*stone/);
  });

  it("checks the block names of a computed base", async () => {
    const run = make(
      (c) => c.set(0, 0, 0, item("stone")),
      "x",
      () => "watr",
    );
    await expect(run).rejects.toThrow(/watr.*water/);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("notices a damaged, missing or swapped file", async () => {
    for (const y of [0, 1, 2]) await make((c) => c.set(0, y, 0, "stone"), `v${y}`);
    const history = loadHistory(dir);
    const [one, two] = history as [MigrationFile, MigrationFile];
    const bytes = readFileSync(two.path);
    expect(() => decodeMigration(bytes.subarray(0, -1))).toThrow(/edited or damaged/);
    const changed = Buffer.from(bytes);
    changed[60] = (changed[60] as number) ^ 1;
    expect(() => decodeMigration(changed)).toThrow(/edited or damaged/);

    renameSync(two.path, join(dir, "aside"));
    expect(() => loadHistory(dir)).toThrow(/file for Ver\.2 is missing/);
    renameSync(join(dir, "aside"), two.path);
    rmSync(one.path);
    const elsewhere = join(dir, "elsewhere");
    const other = await makeWorldVersion(
      defineWorld({ draw: (c) => c.set(9, 9, 9, "stone") }),
      elsewhere,
      "other",
    );
    writeFileSync(one.path, readFileSync((other as MigrationFile).path));
    expect(() => loadHistory(dir)).toThrow(/made from a different Ver\.1/);
  });

  it("plans steps from where the world is, an unfinished migration first", async () => {
    for (const y of [0, 1, 2]) await make((c) => c.set(0, y, 0, "stone"), `v${y}`);
    const history = loadHistory(dir);
    const state = (version: number, pending?: number) => ({
      version,
      hash: history[version - 1]?.hash ?? "",
      ...(pending !== undefined
        ? { pending: { version: pending, hash: (history[pending - 1] as MigrationFile).hash } }
        : {}),
    });
    const plan = (from: ReturnType<typeof state>, target: number): string =>
      planSteps(from, history, target)
        .map((s) => `${s.direction}${s.migration.version}`)
        .join(" ");
    expect(plan(state(0), 3)).toBe("up1 up2 up3");
    expect(plan(state(3), 1)).toBe("down3 down2");
    expect(plan(state(2), 2)).toBe("");
    // Going to Ver.2 stopped halfway: finish it, or undo it.
    expect(plan(state(1, 2), 3)).toBe("up2 up3");
    expect(plan(state(1, 2), 1)).toBe("down2");
    // Going back from Ver.2 stopped halfway.
    expect(plan(state(2, 2), 1)).toBe("down2");
    expect(plan(state(2, 2), 2)).toBe("up2");
    expect(() => plan(state(0), 4)).toThrow(/no Ver\.4/);
    expect(() => planSteps({ version: 2, hash: "ff" }, history, 3)).toThrow(/world.s Ver\.2/);

    const status = (from: Parameters<typeof planSteps>[0]) =>
      statusLines("world", from, history).join("\n");
    expect(status(state(2))).toMatch(/→ Ver\.2/);
    expect(status(state(2))).not.toContain("Warning");
    for (const foreign of [
      { version: 2, hash: "ff" },
      { version: 9, hash: "ff" },
      { ...state(1), pending: { version: 2, hash: "ff" } },
    ]) {
      expect(status(foreign)).toMatch(/Warning: the file of the world's Ver\.[29]/);
    }
    expect(status({ version: 2, hash: "ff" })).not.toContain("→");
  });

  it("says what a refused Ver. left behind", async () => {
    const migration = (await make((c) => c.set(0, 0, 0, "stone"))) as MigrationFile;
    const up = { migration, direction: "up" } as const;
    expect(refusalMessage(up, false, "no such block")).toMatch(
      /Ver\.1 cannot be applied, and none of it was: no such block\nIf no server has it yet, delete /,
    );
    // Begun by an earlier run: neither "untouched" nor "delete the file".
    const resumed = refusalMessage(up, true, "no such block");
    expect(resumed).toContain("may be in the world already");
    expect(resumed).not.toMatch(/none of it|delete/);
    expect(refusalMessage({ migration, direction: "down" }, false, "x")).not.toContain("delete");
  });

  it("works from the command line in dist mode, and shows in the capability manifest", async () => {
    const src = join(dir, "src");
    mkdirSync(src);
    // Build into a package of its own, as the launcher prefers a
    // dist/ of the checkout: this pins the dist-mode path (plain
    // node dist/cli.js, which re-execs under tsx for `world`)
    // instead of depending on whether the checkout happens to
    // have a dist/ when the suite runs.
    const repoRoot = join(import.meta.dirname, "..");
    const pkg = join(dir, "pkg");
    mkdirSync(pkg);
    for (const name of readdirSync(repoRoot)) {
      if (![".git", "bin", "dist", "build"].includes(name))
        symlinkSync(join(repoRoot, name), join(pkg, name));
    }
    cpSync(join(repoRoot, "bin"), join(pkg, "bin"), { recursive: true });
    const built = spawnSync(
      process.execPath,
      [
        join(repoRoot, "node_modules/typescript/bin/tsc"),
        "-p",
        "tsconfig.build.json",
        "--outDir",
        join(pkg, "dist"),
      ],
      { cwd: repoRoot, encoding: "utf8", timeout: 300_000 },
    );
    expect(built.status, built.stdout + built.stderr).toBe(0);
    const addon = JSON.stringify(join(pkg, "src/addons/world/index.ts"));
    writeFileSync(
      join(src, "town.ts"),
      `import { defineWorld } from ${addon};\n` +
        `export default defineWorld({ world: "town", draw: (c) => c.set(0, 0, 0, "stone") });\n`,
    );
    const cli = (...args: string[]) =>
      spawnSync(process.execPath, [join(pkg, "bin/skript-ts.mjs"), "world", ...args], {
        cwd: src,
        encoding: "utf8",
      });
    const made = cli("make", "最初の町", "--file", "town.ts", "--json");
    expect(made.stderr).toContain("Make");
    expect(JSON.parse(made.stdout)).toMatchObject({ ok: true, version: 1, changed: 1 });
    expect(existsSync(join(src, "town.migrations", "0001-最初の町.stsworld"))).toBe(true);
    expect(cli("status", "--file", "town.ts").stdout).toContain("Ver.1  最初の町  1 blocks");
    // The source path (tsx already loaded, so no re-exec) is the
    // launcher's other mode; walk it directly so pinning the dist
    // path above does not drop its coverage.
    const tsxLoader = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
    const sourceStatus = spawnSync(
      process.execPath,
      ["--import", tsxLoader, join(repoRoot, "src/cli.ts"), "world", "status", "--file", "town.ts"],
      { cwd: src, encoding: "utf8" },
    );
    expect(sourceStatus.stdout).toContain("Ver.1  最初の町  1 blocks");
    const up = cli("up", "--file", "town.ts");
    expect(up.status).not.toBe(0);
    expect(up.stderr).toContain("--server-dir");
    writeFileSync(join(src, "server.properties"), "");
    const nothing = cli("up", "--file", "town.ts", "--dir", "nowhere", "--server-dir", ".");
    expect(nothing.status).toBe(1);
    expect(nothing.stderr).toContain(join("src", "nowhere"));

    const outDir = join(dir, "out");
    const build = await buildProject({ rootDir: src, srcDir: src, outDir, ignore: [] });
    const manifest = JSON.parse(readFileSync(build.capabilitiesPath, "utf8")) as unknown;
    expect(manifest).toEqual({
      version: 1,
      scripts: {},
      worlds: { "town.ts": { engineOnly: true, world: "town" } },
    });
  }, 60_000);
});
