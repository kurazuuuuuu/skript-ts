import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync, inflateRawSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { command, executeConsoleCommand, script, str } from "../src/index.js";
import { encodePng } from "../src/packgen.js";
import { decodePng } from "../src/pngdecode.js";
import { type ViewName, eyeCamera, viewCamera } from "../src/preview/camera.js";
import { parsePreviewArgs } from "../src/preview/cli.js";
import { evaluate } from "../src/preview/evaluate.js";
import { renderPage } from "../src/preview/html.js";
import { looksOf } from "../src/preview/looks.js";
import { decodeTexture } from "../src/preview/png.js";
import { type Image, type Scene, renderView } from "../src/preview/render.js";
import { TextureSource } from "../src/preview/textures.js";

/** A scene from setblock / fill commands. */
function sceneOf(...commands: string[]): { scene: Scene; parts: Scene["bounds"][] } {
  const body = commands.map((text) => executeConsoleCommand(str(text)));
  const { worlds } = evaluate([{ name: "t.ts", script: script(command("go", null, body)) }]);
  const map = worlds.get("world");
  const survey = map?.survey();
  if (map === undefined || survey === undefined || survey.bounds === null) throw new Error("empty");
  return {
    scene: { map, looks: looksOf(map.palette), bounds: survey.bounds },
    parts: survey.parts,
  };
}

const HUES = { R: 0xff0000, G: 0x66cc00, B: 0x3333cc, Y: 0xffcc33, ".": 0x99b5d1 };

/**
 * An image as letters: one per 8x8 pixels, by hue. Brightness is
 * left out on purpose, so changing the light keeps these valid.
 */
function sketch({ width, height, rgba }: Image): string[] {
  const unit = (rgb: readonly number[]): number[] => {
    const length = Math.hypot(...rgb) || 1;
    return rgb.map((c) => c / length);
  };
  const hues = Object.entries(HUES).map(
    ([letter, c]) => [letter, unit([c >> 16, (c >> 8) & 255, c & 255])] as const,
  );
  const rows: string[] = [];
  for (let y = 4; y < height; y += 8) {
    let row = "";
    for (let x = 4; x < width; x += 8) {
      const at = (y * width + x) * 4;
      const pixel = unit([...rgba.subarray(at, at + 3)]);
      const score = (hue: readonly number[]): number =>
        pixel.reduce((sum, c, i) => sum + c * (hue[i] as number), 0);
      row += hues.reduce((best, next) => (score(next[1]) > score(best[1]) ? next : best))[0];
    }
    rows.push(row);
  }
  return rows;
}

const draw = (commands: string[], view: ViewName, w = 160, h = 120): string[] => {
  const { scene, parts } = sceneOf(...commands);
  return sketch(renderView(scene, (cw, ch) => viewCamera(view, parts, cw, ch), w, h));
};

/** A red floor with a lime wall on its north side, a blue post in the south-east, gold on top. */
const YARD = [
  "fill 0 64 0 4 64 4 red_concrete",
  "fill 0 65 0 4 66 0 lime_concrete",
  "fill 4 65 4 4 67 4 blue_concrete",
  "setblock 4 68 4 gold_block",
];

describe("rendering", () => {
  it("draws the named views from the side they are named after", () => {
    expect(draw(YARD, "iso").join("\n")).toMatchInlineSnapshot(`
      "....................
      ....................
      ....................
      ....................
      .........GGG........
      .........GGGG.......
      .........YYGGGG.....
      ........RYYGGGGG....
      ......RRR.BRGGGG....
      ....RRRRRBBRRYGY....
      ....RRRRRBBRRRRR....
      ......RRRBBRRR......
      .......RRRRR........
      .........RR.........
      ...................."
    `);
    expect(draw(YARD, "south").join("\n")).toMatchInlineSnapshot(`
      "....................
      ....................
      ....................
      ............YY......
      ............YY......
      ............BB......
      ............BB......
      ......GGGGGGBB......
      ......GGGGGGBB......
      ......GGGGGGBB......
      ......RRRRRRRR......
      ....................
      ....................
      ....................
      ...................."
    `);
    expect(draw(YARD, "top").join("\n")).toMatchInlineSnapshot(`
      "....................
      ....................
      ....................
      ......GGGGGGGG......
      ......GGGGGGGG......
      ......RRRRRRRR......
      ......RRRRRRRR......
      ......RRRRRRRR......
      ......RRRRRRRR......
      ......RRRRRRRR......
      ......RRRRRRYY......
      ....................
      ....................
      ....................
      ...................."
    `);
  });

  it("draws a slab half as high as a block", () => {
    const rows = draw(
      ["setblock 0 64 0 red_concrete", "setblock 1 64 0 oak_slab"],
      "south",
      480,
      160,
    );
    const height = (letters: RegExp, column: number): number =>
      rows.filter((row) => letters.test(row[column] as string)).length;
    expect(height(/R/, 27)).toBeGreaterThanOrEqual(4);
    expect(height(/[^.]/, 32)).toBeLessThanOrEqual(3);
  });

  it("puts points in front of or behind blocks", () => {
    const { scene, parts } = sceneOf("setblock 0 64 0 red_concrete");
    const withPoint = (z: number): string =>
      sketch(
        renderView(
          { ...scene, points: [{ x: 0.5, y: 64.5, z, color: 0x66cc00, size: 0.6 }] },
          (w, h) => viewCamera("south", parts, w, h),
          160,
          120,
        ),
      ).join("");
    expect(withPoint(1.5)).toContain("G");
    expect(withPoint(-0.5)).not.toContain("G");
  });

  it("draws the same image every time", () => {
    const { scene } = sceneOf(...YARD);
    const shot = (): Image =>
      renderView(scene, (w, h) => eyeCamera([9, 69, 11], [2, 65, 2], 60, w, h), 64, 48);
    expect(shot().rgba).toEqual(shot().rgba);
  });

  it("draws blocks beside and behind the eye without filling the image", () => {
    const { scene } = sceneOf("fill -20 64 -20 20 64 20 red_concrete");
    const rows = sketch(
      renderView(scene, (w, h) => eyeCamera([0.5, 66, 0.5], [9, 66, 0.5], 60, w, h), 80, 80),
    );
    expect(rows.map((row) => row[5]).join("")).toMatch(/^\.{4,5}R{5,6}$/);
  });
});

describe("the interactive page", () => {
  it("carries every block, no outside address, and escapes text", () => {
    const { scene } = sceneOf(...YARD, "setblock 0 80 0 barrier");
    const page = renderPage({
      ...scene,
      title: "</title><b>",
      summary: "</script>",
      skipped: [{ what: "a<b", why: "c", count: 1 }],
      describe: (r) => `${r.what}: ${r.why}`,
    });
    expect(page).not.toMatch(/https?:|<\/script>",|<b>|a<b/);
    const packed = /id="blocks">([^<]+)</.exec(page)?.[1] as string;
    const bytes = inflateRawSync(Buffer.from(packed, "base64"));
    const ids = new Uint16Array(new Uint8Array(bytes.subarray(12)).buffer);
    expect(ids.filter((id) => id !== 0)).toHaveLength(25 + 10 + 3 + 1);
  });
});

describe("texture images", () => {
  /** The same pixels as a PNG with another color type and bit depth. */
  const png = (type: number, bits: number, row: number[], extra: [string, number[]][] = []) => {
    const base = encodePng(2, 1, new Uint8Array(8));
    const chunk = (name: string, data: Uint8Array): Buffer => {
      const out = Buffer.alloc(12 + data.length); // decodeTexture does not read checksums
      out.writeUInt32BE(data.length, 0);
      out.write(name, 4, "latin1");
      out.set(data, 8);
      return out;
    };
    const header = Buffer.from(base.subarray(16, 29));
    header[8] = bits;
    header[9] = type;
    return Buffer.concat([
      base.subarray(0, 8),
      chunk("IHDR", header),
      ...extra.map(([name, data]) => chunk(name, Uint8Array.from(data))),
      chunk("IDAT", deflateSync(Uint8Array.from([0, ...row]))),
    ]);
  };
  const pixels = (image: Buffer): number[] => [...(decodeTexture(image)?.rgba ?? [])];

  it("reads gray, palette and color images of every depth", () => {
    expect(pixels(png(0, 8, [7, 200]))).toEqual([7, 7, 7, 255, 200, 200, 200, 255]);
    expect(pixels(png(0, 1, [0b01000000]))).toEqual([0, 0, 0, 255, 255, 255, 255, 255]);
    expect(pixels(png(4, 8, [9, 50, 10, 60]))).toEqual([9, 9, 9, 50, 10, 10, 10, 60]);
    expect(
      pixels(
        png(
          3,
          4,
          [0x10],
          [
            ["PLTE", [1, 2, 3, 4, 5, 6]],
            ["tRNS", [0]],
          ],
        ),
      ),
    ).toEqual([4, 5, 6, 255, 1, 2, 3, 0]);
    expect(pixels(encodePng(1, 1, Uint8Array.from([1, 2, 3, 4])))).toEqual([1, 2, 3, 4]);
    expect(decodeTexture(png(0, 16, [0, 7, 0, 200]))).toBeNull();
    expect(decodeTexture(Buffer.from("no png"))).toBeNull();
  });
});

describe("texture sources", () => {
  const pack = mkdtempSync(join(tmpdir(), "skript-ts-pack-"));
  afterAll(() => rmSync(pack, { recursive: true, force: true }));

  it("finds textures by block name in a pack without models", () => {
    expect(() => new TextureSource(pack)).toThrow("has no assets/minecraft/textures/block folder");
    const folder = join(pack, "assets", "minecraft", "textures", "block");
    mkdirSync(folder, { recursive: true });
    const paint = (name: string, red: number): void =>
      writeFileSync(join(folder, `${name}.png`), encodePng(1, 1, Uint8Array.of(red, 0, 0, 255)));
    paint("stone", 1);
    paint("oak_log", 2);
    paint("oak_log_top", 3);
    const source = new TextureSource(pack);
    const reds = (name: string): (number | undefined)[] | null => {
      const found = source.block({ name, props: {} });
      return found && [found.side, found.top, found.bottom].map(({ rgba }) => rgba[0]);
    };
    expect(reds("stone")).toEqual([1, 1, 1]);
    expect(reds("oak_log")).toEqual([2, 3, 3]);
    expect(reds("stone_stairs")).toBeNull();
  });
});

describe("skript-ts preview", () => {
  const dir = mkdtempSync(join(tmpdir(), "skript-ts-preview-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(import.meta.dirname, "..");
  // Not through bin/skript-ts.mjs, which prefers a dist/ that may be out of date.
  const source = ["--import", "tsx", join(root, "src", "cli.ts")];
  const cli = (...args: string[]): string =>
    execFileSync(process.execPath, [...source, "preview", ...args], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });

  it("writes images and reports as JSON", () => {
    const out = join(dir, "w.png");
    const options = "--at 0,64,0 --run /wbuild --view iso,top --size 160x120".split(" ");
    const result = JSON.parse(
      cli("examples/world.ts", ...options, "--out", out, "--html", join(dir, "w.html"), "--json"),
    ) as Record<string, unknown>;
    expect(result).toMatchObject({
      ok: true,
      ran: ["/wbuild"],
      blocks: 2,
      bounds: { min: [2, 64, 0], max: [2, 65, 0] },
      materials: [
        { name: "gold_block", count: 1 },
        { name: "stone", count: 1 },
      ],
      images: [{ file: join(dir, "w-iso.png") }, { file: join(dir, "w-top.png") }],
      skipped: [],
    });
    const image = decodePng(readFileSync(join(dir, "w-top.png")));
    expect([image.width, image.height]).toEqual([160, 120]);
  });

  it("fails with the reasons when there is nothing to draw", () => {
    const fail = (...args: string[]): { status?: number; stdout?: string; stderr?: string } => {
      try {
        cli(...args);
        return {};
      } catch (error) {
        return error as ReturnType<typeof fail>;
      }
    };
    const empty = fail("examples/world.ts");
    expect(empty.status).toBe(1);
    expect(empty.stdout).toContain("examples/world.ts:87:3  setBlockAt: only known at run time");
    expect(empty.stderr).toContain("places no blocks");
    const mistyped = fail("examples/world.ts", "--run", "/typo", "--json");
    expect(mistyped.status).toBe(1);
    expect(JSON.parse(mistyped.stdout ?? "")).toMatchObject({ command: "preview", ok: false });
  });

  it("parses slices and refuses unknown values", () => {
    const parse = (...args: string[]) => parsePreviewArgs(["a.ts", ...args]);
    expect(parse("--slice", "y=70", "--slice", "x=-5..5")).toMatchObject({
      slices: { min: [-5, -Infinity, -Infinity], max: [5, 70, Infinity] },
    });
    expect(parse("--help")).toBe("help");
    expect(() => parse("--view", "up")).toThrow(/unknown view: up/);
    expect(() => parse("--slice", "70")).toThrow(/--slice/);
    expect(() => parse("--at", "1,2")).toThrow(/--at/);
    expect(() => parse("--size", "9x9")).toThrow(/--size/);
    expect(() => parse("--eye", "1,2,3")).toThrow(/go together/);
    expect(() => parsePreviewArgs([])).toThrow(/one script/);
  });
});
