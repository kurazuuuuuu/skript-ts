// The states that come from the blocks around (src/addons/world/connect.ts).
// fixtures/connect-scenes.txt is what Paper 26.4.1 made of random
// scenes, and 1.21.11 made the same of them.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { deflateSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeWorldVersion, runWorldCommand, type MakeOptions } from "../src/cli/world.js";
import { WorldCanvas, defineWorld, type WorldOptions } from "../src/addons/world/index.js";
import { connectBlocks, type ConnectResult } from "../src/addons/world/connect.js";
import { loadHistory, replay } from "../src/addons/world/migration.js";
import { findWorld, readWorld } from "../src/addons/world/region.js";

type Cells = Record<string, string>;
const at = (key: string): [number, number, number] =>
  key.split(" ").map(Number) as [number, number, number];

function draw(cells: Cells): WorldCanvas {
  const canvas = new WorldCanvas();
  for (const [key, block] of Object.entries(cells)) canvas.set(...at(key), block);
  return canvas;
}

describe("connectBlocks", () => {
  it("makes of a scene what the server makes of it", () => {
    const scenes = readFileSync(join(import.meta.dirname, "fixtures/connect-scenes.txt"), "utf8")
      .trimEnd()
      .split("\n")
      .filter((line) => !line.startsWith("#"));
    expect(scenes.length).toBe(300);
    for (const scene of scenes) {
      // 3 x 3 x 3 cells, x before z before y: "written>worked out", or one text for both.
      const cells = scene.split(" ").map((cell) => cell.split(">") as [string, string?]);
      const canvas = new WorldCanvas();
      const position = (i: number) => [i % 3, Math.floor(i / 9), Math.floor(i / 3) % 3] as const;
      cells.forEach(([written], i) => canvas.set(...position(i), written));
      connectBlocks(canvas);
      const expected = new WorldCanvas();
      cells.forEach(([written, after], i) => expected.set(...position(i), after ?? written));
      cells.forEach((_, i) => {
        expect(canvas.get(...position(i)), scene).toBe(expected.get(...position(i)));
      });
    }
  });

  it("joins a row, its corner and a full block, and leaves the rest as drawn", () => {
    const canvas = draw({
      "0 0 0": "oak_fence",
      "1 0 0": "oak_fence",
      "1 0 1": "oak_fence",
      "2 0 0": "stone",
      "9 0 9": "oak_fence",
    });
    expect(connectBlocks(canvas)).toEqual({ drawn: 3, outside: [] });
    expect(canvas.get(0, 0, 0)).toBe("oak_fence[east=true]");
    expect(canvas.get(1, 0, 0)).toBe("oak_fence[east=true,south=true,west=true]");
    expect(canvas.get(1, 0, 1)).toBe("oak_fence[north=true]");
    expect(canvas.get(9, 0, 9)).toBe("oak_fence");
  });

  it("keeps every state the author wrote, and works out the others", () => {
    const canvas = draw({
      "0 0 0": "cobblestone_wall[east=none]",
      "1 0 0": "cobblestone_wall",
      "0 0 1": "cobblestone_wall",
      "5 0 0": "oak_stairs[facing=north,shape=straight]",
      "5 0 -1": "oak_stairs[facing=west]",
    });
    connectBlocks(canvas);
    expect(canvas.get(0, 0, 0)).toBe("cobblestone_wall[east=none,south=low]");
    expect(canvas.get(1, 0, 0)).toBe("cobblestone_wall[west=low]");
    expect(canvas.get(5, 0, 0)).toBe("oak_stairs[facing=north,shape=straight]");
  });

  it("works across the borders of sections", () => {
    const canvas = draw({ "15 15 15": "stone_brick_wall", "16 15 15": "stone_brick_wall" });
    canvas.set(15, 16, 15, "stone");
    connectBlocks(canvas);
    expect(canvas.get(15, 15, 15)).toBe("stone_brick_wall[east=tall]");
    expect(canvas.get(16, 15, 15)).toBe("stone_brick_wall[west=low]");
  });

  it("does not fail when base only knows the drawn heights (issue #255)", () => {
    const canvas = new WorldCanvas({
      height: [0, 2],
      base: (x, y, z) => {
        if (y < 0 || y > 2) throw new RangeError(`no layer at y=${y}`);
        return "cobblestone_wall";
      },
    });
    canvas.set(0, 2, 0, "cobblestone_wall");
    canvas.set(1, 2, 0, "cobblestone_wall");
    expect(() => connectBlocks(canvas)).not.toThrow();
    expect(canvas.get(0, 2, 0)).toContain("east=low");
    expect(canvas.get(1, 2, 0)).toContain("west=low");
  });

  it("works out given-up cells from what they were drawn as (issues #255, #299)", () => {
    const previous = draw({
      "0 0 0": "cobblestone_wall[east=low]",
      "1 0 0": "cobblestone_wall[west=low]",
    });
    const canvas = new WorldCanvas({ base: "cobblestone_wall" });
    const result = connectBlocks(canvas, { previous, world: () => null });
    const at00 = result.outside.find((o) => o.x === 0 && o.y === 0 && o.z === 0);
    const at10 = result.outside.find((o) => o.x === 1 && o.y === 0 && o.z === 0);
    // The pair names the drawn block as `before`, so it replaces the
    // diff's pair to the plain base instead of masking the removal:
    // the base wall joins its neighbour both ways.
    expect(at00).toMatchObject({
      before: "cobblestone_wall[east=low]",
      after: "cobblestone_wall[east=low]",
    });
    expect(at10).toMatchObject({
      before: "cobblestone_wall[west=low]",
      after: "cobblestone_wall[west=low]",
    });
  });

  it("joins a given-up cell to a drawn neighbour, from its drawn state (issue #299)", () => {
    const previous = draw({
      "0 0 0": "cobblestone_wall[east=tall]",
      "1 0 0": "cobblestone_wall[west=low]",
    });
    const canvas = new WorldCanvas({ base: "cobblestone_wall" });
    canvas.set(1, 0, 0, "cobblestone_wall");
    const result = connectBlocks(canvas, { previous, world: () => null });
    expect(canvas.get(1, 0, 0)).toContain("west=low");
    expect(result.outside).toContainEqual({
      x: 0,
      y: 0,
      z: 0,
      before: "cobblestone_wall[east=tall]",
      after: "cobblestone_wall[east=low]",
    });
  });
});

// --- a saved world ----------------------------------------------------

let server = "";
beforeEach(() => {
  server = mkdtempSync(join(tmpdir(), "skript-ts-connect-"));
});
afterEach(() => rmSync(server, { recursive: true, force: true }));

const FOLDERS = {
  "1.21.11": "world",
  newer: "world/dimensions/minecraft/overworld",
} as const;
type Format = keyof typeof FOLDERS;

/** NBT, as far as a chunk needs it. */
const text = (s: string): Buffer => {
  const bytes = Buffer.from(s);
  const length = Buffer.alloc(2);
  length.writeUInt16BE(bytes.length);
  return Buffer.concat([length, bytes]);
};
const int = (n: number): Buffer => {
  const out = Buffer.alloc(4);
  out.writeInt32BE(n);
  return out;
};
const tag = (type: number, name: string, body: Buffer): Buffer =>
  Buffer.concat([Buffer.from([type]), text(name), body]);
const compound = (...tags: Buffer[]): Buffer => Buffer.concat([...tags, Buffer.from([0])]);

function paletteEntry(block: string, format: Format): Buffer {
  const [name, written] = block.replace("]", "").split("[") as [string, string?];
  const states = compound(
    ...(written ?? "")
      .split(",")
      .filter((s) => s !== "")
      .map((s) => s.split("=") as [string, string])
      .map(([key, value]) => tag(8, key, text(value))),
  );
  const id = text(`minecraft:${name}`);
  if (format === "1.21.11") return compound(tag(8, "Name", id), tag(10, "Properties", states));
  return written === undefined
    ? compound(tag(8, "", id))
    : compound(tag(8, "id", id), tag(10, "properties", states));
}

/** Save blocks, all of one chunk section, the way a server does. */
function save(cells: Cells, format: Format = "1.21.11", record?: object): void {
  const folder = join(server, FOLDERS[format]);
  mkdirSync(join(folder, "region"), { recursive: true });
  if (record !== undefined) {
    writeFileSync(join(folder, "skript-ts-world.json"), JSON.stringify(record));
  }
  const positions = Object.keys(cells).map(at);
  const [x0, y0, z0] = positions[0]!.map((v) => v >> 4) as [number, number, number];
  const palette = ["air", ...new Set(Object.values(cells))];
  const data = Buffer.alloc(256 * 8);
  for (const [key, block] of Object.entries(cells)) {
    const [x, y, z] = at(key);
    expect([x >> 4, y >> 4, z >> 4]).toEqual([x0, y0, z0]);
    const index = ((y & 15) << 8) | ((z & 15) << 4) | (x & 15);
    const offset = (index >> 4) * 8;
    const shift = BigInt((index & 15) * 4);
    data.writeBigUInt64BE(
      data.readBigUInt64BE(offset) | (BigInt(palette.indexOf(block)) << shift),
      offset,
    );
  }
  const entries = palette.map((block) => paletteEntry(block, format));
  const states = compound(
    tag(9, "palette", Buffer.concat([Buffer.from([10]), int(entries.length), ...entries])),
    tag(12, "data", Buffer.concat([int(256), data])),
  );
  const section = compound(tag(1, "Y", Buffer.from([y0 & 0xff])), tag(10, "block_states", states));
  const chunk = tag(
    10,
    "",
    compound(tag(9, "sections", Buffer.concat([Buffer.from([10]), int(1), section]))),
  );
  const packed = deflateSync(chunk);
  const region = Buffer.alloc(4 * 4096);
  region.writeUInt32BE((2 << 8) | 2, ((x0 & 31) + (z0 & 31) * 32) * 4);
  region.writeUInt32BE(packed.length + 1, 2 * 4096);
  region.writeUInt8(2, 2 * 4096 + 4);
  packed.copy(region, 2 * 4096 + 5);
  writeFileSync(join(folder, "region", `r.${x0 >> 5}.${z0 >> 5}.mca`), region);
}

describe("readWorld", () => {
  it.each(Object.keys(FOLDERS) as Format[])("reads what %s saves", (format) => {
    save({ "-1 -60 -1": "oak_fence[north=true]", "-16 -64 -16": "stone" }, format);
    const block = readWorld(findWorld(server, "world").blocks);
    expect(block(-1, -60, -1)).toBe("oak_fence[north=true]");
    expect(block(-16, -64, -16)).toBe("stone");
    expect(block(-2, -60, -1)).toBe("air");
    expect(block(-1, 100, -1)).toBe("air");
    expect(block(0, -60, 0)).toBeNull();
  });

  it("finds the blocks after an update, which leaves the old folder behind", () => {
    save({ "0 0 0": "stone" });
    save({ "0 0 0": "granite" }, "newer");
    expect(readWorld(findWorld(server, "world").blocks)(0, 0, 0)).toBe("granite");
    expect(() => findWorld(server, "elsewhere")).toThrow('no saved world "elsewhere"');
  });

  it("finds the other dimensions, whose record 1.21.11 keeps one level up", () => {
    mkdirSync(join(server, "world_nether/DIM-1/region"), { recursive: true });
    mkdirSync(join(server, "world/dimensions/minecraft/the_end/region"), { recursive: true });
    expect(findWorld(server, "world_nether")).toEqual({
      blocks: join(server, "world_nether/DIM-1"),
      record: join(server, "world_nether/skript-ts-world.json"),
    });
    expect(findWorld(server, "world_the_end")).toEqual({
      blocks: join(server, "world/dimensions/minecraft/the_end"),
      record: join(server, "world/dimensions/minecraft/the_end/skript-ts-world.json"),
    });
    mkdirSync(join(server, "world/dimensions/minecraft/the_nether/region"), { recursive: true });
    expect(findWorld(server, "world_nether").blocks).toBe(
      join(server, "world/dimensions/minecraft/the_nether"),
    );
  });
});

describe("world make", () => {
  const dir = (): string => join(server, "migrations");
  const make = async (
    cells: Cells,
    connect: WorldOptions["connect"],
    options: MakeOptions = {},
  ) => {
    let seen: { result: ConnectResult | null; left: number } | undefined;
    const definition = defineWorld({
      draw: (canvas) => {
        for (const [key, block] of Object.entries(cells)) canvas.set(...at(key), block);
      },
      ...(connect === undefined ? {} : { connect }),
    });
    const made = await makeWorldVersion(definition, dir(), "test", {
      ...options,
      onConnect: (result, left) => (seen = { result, left }),
    });
    return { made, ...seen! };
  };
  const row: Cells = { "0 0 0": "oak_fence", "1 0 0": "oak_fence" };
  /** What the pairs of a Ver. turn into what. */
  const pairs = (made: { palette: string[]; pairs: [number, number][] } | null) =>
    made!.pairs.map(([a, b]) => `${made!.palette[a]} > ${made!.palette[b]}`).sort();

  it("changes nothing unless it is asked to, and says what is left", async () => {
    const { made, result, left } = await make(row, undefined);
    expect(pairs(made)).toEqual(["air > oak_fence"]);
    expect(made!.outside).toBeUndefined();
    expect([result, left]).toEqual([null, 2]);
    expect((await make(row, { from: 2 })).made!.version).toBe(2);
  });

  it("makes an old Ver. again to the same hash", async () => {
    const first = (await make(row, undefined)).made!;
    rmSync(dir(), { recursive: true });
    expect((await make(row, { from: 2 })).made!.hash).toBe(first.hash);
    const second = await make(row, { from: 2 });
    expect(second.made!.changed).toBe(2);
    expect(pairs(second.made)).toEqual([
      "oak_fence > oak_fence[east=true]",
      "oak_fence > oak_fence[west=true]",
    ]);
    expect((await make(row, { from: 2 })).made).toBeNull();
  });

  it("joins blocks outside the drawing, and leaves them unmanaged", async () => {
    const posts = "oak_fence[east=false,north=true,south=false,waterlogged=false,west=false]";
    save({ "2 0 0": posts, "0 0 1": "stone", "5 0 0": posts });
    const { made, result } = await make(row, true, { serverDir: server });
    expect(result!.outside).toEqual([
      {
        x: 2,
        y: 0,
        z: 0,
        before: "oak_fence[north=true,waterlogged=false]",
        after: "oak_fence[north=true,waterlogged=false,west=true]",
      },
    ]);
    expect(made!.changed).toBe(3);
    expect(made!.outside).toHaveLength(1);
    const canvas = new WorldCanvas();
    for (const migration of loadHistory(dir())) replay(canvas, migration);
    expect(canvas.get(0, 0, 0)).toBe("oak_fence[east=true,south=true]");
    expect(canvas.get(1, 0, 0)).toBe("oak_fence[east=true,west=true]");
    expect(canvas.get(2, 0, 0)).toBeNull();
  });

  it("lets go of them again when the drawn block is gone", async () => {
    save({ "2 0 0": "oak_fence" });
    const { hash } = (await make(row, true, { serverDir: server })).made!;
    const joined = { "0 0 0": "oak_fence[east=true]", "1 0 0": "oak_fence[east=true,west=true]" };
    save({ ...joined, "2 0 0": "oak_fence[west=true]" }, "1.21.11", { version: 1, hash });
    expect((await make(row, true, { serverDir: server })).made).toBeNull();
    const { made } = await make({ "0 0 0": "oak_fence" }, true, { serverDir: server });
    expect(pairs(made)).toEqual([
      "oak_fence[east=true,west=true] > air",
      "oak_fence[east=true] > oak_fence",
      "oak_fence[west=true] > oak_fence",
    ]);
  });

  it("does not look again beside a cell that was given up in an earlier Ver.", async () => {
    save({ "9 0 9": "stone" });
    const first = (await make(row, true, { serverDir: server })).made!;
    save({ "9 0 9": "stone" }, "1.21.11", { version: 1, hash: first.hash });
    const { hash } = (await make({ "0 0 0": "oak_fence" }, true, { serverDir: server })).made!;
    // Someone placed this beside the empty cell, and made it look so on purpose.
    save({ "0 0 0": "oak_fence", "2 0 0": "oak_fence[west=true]" }, "1.21.11", {
      version: 2,
      hash,
    });
    expect((await make({ "0 0 0": "oak_fence" }, true, { serverDir: server })).made).toBeNull();
  });

  it("does not look again beside a drawn block that stays as it was", async () => {
    save({ "2 0 0": "oak_fence", "0 0 9": "stone" });
    const { hash } = (await make(row, true, { serverDir: server })).made!;
    // Someone cut the one outside off on purpose.
    const cut = { "0 0 0": "oak_fence[east=true]", "1 0 0": "oak_fence[east=true,west=true]" };
    save({ ...cut, "2 0 0": "oak_fence", "0 0 9": "stone" }, "1.21.11", { version: 1, hash });
    const { made } = await make({ ...row, "9 0 9": "stone" }, true, { serverDir: server });
    expect(pairs(made)).toEqual(["air > stone"]);
  });

  it("marks a file with blocks outside, so that an older engine refuses it", async () => {
    const start = (): string =>
      readFileSync(join(dir(), readdirSync(dir())[0]!)).toString("latin1", 0, 7);
    await make(row, true);
    expect(start()).toBe("STSWLD1");
    rmSync(dir(), { recursive: true });
    save({ "2 0 0": "oak_fence" });
    await make(row, true, { serverDir: server });
    expect(start()).toBe("STSWLD2");
  });

  it("makes the Ver. although the base fails beside the drawing", async () => {
    const definition = defineWorld({
      base: (_x, y) => ["stone", "dirt"][y]!.toString(),
      draw: (canvas) => canvas.set(0, 1, 0, "cobblestone_wall"),
    });
    const made = await makeWorldVersion(definition, dir(), "one", { onConnect: () => {} });
    expect(made!.changed).toBe(1);
  });

  it("says how many blocks do not join, also when no Ver. is made", async () => {
    const file = join(server, "world.mjs");
    const addon = pathToFileURL(join(import.meta.dirname, "../src/addons/world/index.ts")).href;
    writeFileSync(
      file,
      `import { defineWorld } from ${JSON.stringify(addon)};
      export default defineWorld({ draw(c) { c.set(0, 0, 0, "oak_fence"); c.set(1, 0, 0, "oak_fence"); } });`,
    );
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const said = async (...args: string[]) => {
      log.mockClear();
      await runWorldCommand(["make", "one", "--file", file, "--dir", dir(), ...args], server);
      return log.mock.calls.join("\n");
    };
    try {
      expect(await said()).toContain("2 blocks such as fences");
      expect(await said()).toMatch(/Nothing differs[^]*2 blocks such as fences/);
      expect(JSON.parse(await said("--json"))).toMatchObject({ version: null, unconnected: 2 });
    } finally {
      log.mockRestore();
    }
  });

  it("leaves everything outside alone with outside: false", async () => {
    save({ "2 0 0": "oak_fence" });
    const { made, result } = await make(row, { outside: false }, { serverDir: server });
    expect(result!.outside).toEqual([]);
    expect(made!.changed).toBe(2);
    expect(pairs(made)).toContain("air > oak_fence[east=true,west=true]");
  });

  it("refuses a world at another Ver., and to forget the server", async () => {
    save({ "2 0 0": "oak_fence" });
    await make(row, true, { serverDir: server });
    await expect(make({}, true, { serverDir: server })).rejects.toThrow("is not at Ver.1");
    await expect(make({}, true)).rejects.toThrow("--server-dir");
  });
});
