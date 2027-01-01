/**
 * `skript-ts preview`: draw what a script builds, without a server.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { encodePng } from "../packgen.js";
import {
  type Camera,
  type Vec3,
  VIEWS,
  type ViewName,
  describeView,
  eyeCamera,
  isViewName,
  viewCamera,
} from "./camera.js";
import { MAIN_WORLD, type Remark, evaluate } from "./evaluate.js";
import { renderPage } from "./html.js";
import { loadSources } from "./load.js";
import { looksOf } from "./looks.js";
import { type Point } from "./region.js";
import { renderView } from "./render.js";
import { TextureSource } from "./textures.js";
import { type Bounds, enclose, intersect } from "./voxels.js";

export const PREVIEW_USAGE = `usage:
  skript-ts preview <script.ts|dir> [options]

Draws the blocks a script places, without starting a server.

What to run:
  --at <x,y,z>        where the player or event is; without it, positions that
                      depend on one are not shown
  --run <entry>       run only this entry; repeatable, in order. A command with
                      arguments ("/tower 5") or an event label ("on join").
                      Default: every command, event and periodical, in source
                      order, "on load" first
  --world <name>      the world to draw (default: the first one with blocks)

What to draw:
  --out <file.png>    image to write (default: build/preview/<name>.png)
  --view <names>      ${Object.keys(VIEWS).join(", ")}
                      (default: iso; several, comma separated, write one image each)
  --eye <x,y,z> --target <x,y,z> [--fov <degrees>]
                      a perspective view from a point instead of --view
  --size <WxH>        image size in pixels (default: 1200x900)
  --slice <y=N>       only layers up to y=N; also y=A..B, and x= and z=; repeatable
  --textures <path>   block textures from your own client jar or an unpacked
                      resource pack (default: plain colors)
  --html <file.html>  also write an interactive page to look around in

  --json              print the result as one JSON object`;

/** Written lists stop here; --json carries everything. */
const MAX_LINES = 12;
const MAX_IMAGE_SIDE = 8192;
const HINT = "a later entry may have cleared them again; choose entries with --run";

interface PreviewOptions {
  path: string;
  at: Point | undefined;
  run: string[];
  world: string | undefined;
  out: string | undefined;
  views: ViewName[];
  eye: Vec3 | undefined;
  target: Vec3 | undefined;
  fov: number;
  width: number;
  height: number;
  slices: Bounds;
  textures: string | undefined;
  html: string | undefined;
  json: boolean;
}

const usageError = (message: string): Error => new Error(`${message}\n${PREVIEW_USAGE}`);

function parsePoint(flag: string, raw: string): Point {
  const parts = raw.split(",").map((part) => (part.trim() === "" ? NaN : Number(part)));
  if (parts.length !== 3 || !parts.every(Number.isFinite)) {
    throw usageError(`invalid ${flag} value: ${raw} (expected x,y,z)`);
  }
  return parts as unknown as Point;
}

function parseSlice(raw: string, slices: Bounds): void {
  const match = /^([xyz])=(-?\d+)(?:\.\.(-?\d+))?$/.exec(raw.trim());
  if (match === null) throw usageError(`invalid --slice value: ${raw} (expected y=70 or y=60..70)`);
  const axis = "xyz".indexOf(match[1] as string) as 0 | 1 | 2;
  const first = Number(match[2]);
  const last = match[3] === undefined ? first : Number(match[3]);
  if (match[3] !== undefined) slices.min[axis] = Math.max(slices.min[axis], Math.min(first, last));
  slices.max[axis] = Math.min(slices.max[axis], Math.max(first, last));
}

export function parsePreviewArgs(args: readonly string[]): PreviewOptions | "help" {
  const paths: string[] = [];
  const opts: Omit<PreviewOptions, "path"> = {
    at: undefined,
    run: [],
    world: undefined,
    out: undefined,
    views: [],
    eye: undefined,
    target: undefined,
    fov: 70,
    width: 1200,
    height: 900,
    slices: {
      min: [-Infinity, -Infinity, -Infinity],
      max: [Infinity, Infinity, Infinity],
    },
    textures: undefined,
    html: undefined,
    json: false,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] as string;
    const value = (): string => {
      const next = args[++i];
      if (next === undefined) throw usageError(`missing value for ${arg}`);
      return next;
    };
    switch (arg) {
      case "--at":
        opts.at = parsePoint(arg, value());
        break;
      case "--run":
        opts.run.push(value());
        break;
      case "--world":
        opts.world = value();
        break;
      case "--out":
        opts.out = value();
        break;
      case "--view":
        for (const name of value().split(",")) {
          if (!isViewName(name)) {
            throw usageError(`unknown view: ${name} (known: ${Object.keys(VIEWS).join(", ")})`);
          }
          if (!opts.views.includes(name)) opts.views.push(name);
        }
        break;
      case "--eye":
        opts.eye = parsePoint(arg, value());
        break;
      case "--target":
        opts.target = parsePoint(arg, value());
        break;
      case "--fov": {
        const raw = value();
        opts.fov = Number(raw);
        if (!(opts.fov >= 5 && opts.fov <= 150)) {
          throw usageError(`invalid --fov value: ${raw} (expected 5 to 150 degrees)`);
        }
        break;
      }
      case "--size": {
        const raw = value();
        const match = /^(\d+)x(\d+)$/.exec(raw);
        opts.width = Number(match?.[1]);
        opts.height = Number(match?.[2]);
        const fits = (side: number): boolean => side >= 16 && side <= MAX_IMAGE_SIDE;
        if (!fits(opts.width) || !fits(opts.height)) {
          throw usageError(
            `invalid --size value: ${raw} (expected WxH, each 16 to ${MAX_IMAGE_SIDE})`,
          );
        }
        break;
      }
      case "--slice":
        parseSlice(value(), opts.slices);
        break;
      case "--textures":
        opts.textures = value();
        break;
      case "--html":
        opts.html = value();
        break;
      case "--json":
        opts.json = true;
        break;
      case "-h":
      case "--help":
        return "help";
      default:
        if (arg.startsWith("-")) throw usageError(`unknown option: ${arg}`);
        paths.push(arg);
    }
  }
  if (paths.length !== 1) throw usageError("preview requires one script file or folder");
  if ((opts.eye === undefined) !== (opts.target === undefined)) {
    throw usageError("--eye and --target go together");
  }
  if (opts.eye !== undefined && opts.views.length > 0) {
    throw usageError("--view and --eye are two ways to choose the camera; use one");
  }
  return { ...opts, path: paths[0] as string };
}

const thousands = (n: number): string => n.toLocaleString("en-US");
const plural = (n: number, noun: string): string => `${thousands(n)} ${noun}${n === 1 ? "" : "s"}`;
const span = ({ min, max }: Bounds): string => `${min.join(",")} to ${max.join(",")}`;

interface Material {
  name: string;
  count: number;
}

export async function runPreviewCommand(args: readonly string[]): Promise<number> {
  const print = console.log.bind(console);
  try {
    return await preview(args, print);
  } catch (error) {
    // Whoever asked for JSON gets JSON, also about a mistyped option.
    if (!args.includes("--json")) throw error;
    const message = error instanceof Error ? error.message : String(error);
    print(JSON.stringify({ command: "preview", ok: false, error: message }));
    return 1;
  }
}

async function preview(args: readonly string[], print: (text: string) => void): Promise<number> {
  const opts = parsePreviewArgs(args);
  if (opts === "help") {
    console.log(PREVIEW_USAGE);
    return 0;
  }
  const rootDir = process.cwd();
  if (opts.json) {
    // stdout carries the JSON object only, whatever the script modules log.
    console.log = console.error;
    console.info = console.error;
  }
  const shorten = (file: string): string => {
    const short = relative(rootDir, file);
    return short.startsWith("..") ? file : short;
  };
  const line = (text = ""): void => {
    if (!opts.json) print(text);
  };
  const timings: Record<string, number> = {};
  let since = performance.now();
  const lap = (name: string): void => {
    const now = performance.now();
    timings[name] = Math.round(now - since);
    since = now;
  };

  const path = resolve(rootDir, opts.path);
  const sources = await loadSources(path, rootDir);
  lap("loadMs");
  const result = evaluate(sources, {
    run: opts.run,
    ...(opts.at === undefined ? {} : { at: opts.at }),
  });
  lap("evaluateMs");

  const place = (remark: Remark): string => {
    const { loc } = remark;
    if (loc === undefined) return "";
    return `${shorten(resolve(rootDir, loc.file))}:${loc.line}:${loc.column}`;
  };
  const describe = (remark: Remark): string => {
    const where = place(remark);
    const times = remark.count === 1 ? "" : ` (${thousands(remark.count)} times)`;
    return `${where === "" ? "" : `${where}  `}${remark.what}: ${remark.why}${times}`;
  };

  // Choose the world, and what of it is in view.
  const surveys = [...result.worlds].map(([name, map]) => ({ name, map, ...map.survey() }));
  const filled = surveys.filter((survey) => survey.bounds !== null);
  const chosen =
    opts.world === undefined
      ? (filled.find((survey) => survey.name === MAIN_WORLD) ?? filled[0])
      : filled.find((survey) => survey.name === opts.world);
  const others = filled.filter((survey) => survey !== chosen).map((survey) => survey.name);

  const materials: Material[] = [];
  let blocks = 0;
  let invisible = 0;
  const images: { file: string; view: string }[] = [];
  let html: string | null = null;
  let problem: string | null = null;
  let inView: Bounds | null = null;

  if (chosen === undefined || chosen.bounds === null) {
    problem =
      opts.world !== undefined
        ? `no blocks in world "${opts.world}"` +
          (others.length > 0 ? ` (blocks are in: ${others.join(", ")})` : "")
        : surveys.length > 0
          ? `no blocks are left at the end; ${HINT}`
          : "this script places no blocks the preview can work out";
  } else {
    const { map, counts, parts, bounds } = chosen;
    const { palette } = map;
    const looks = looksOf(
      palette,
      opts.textures === undefined ? null : new TextureSource(resolve(rootDir, opts.textures)),
    );
    const byName = new Map<string, number>();
    for (const [id, count] of counts) {
      const { name } = palette.states[id] as (typeof palette.states)[number];
      byName.set(name, (byName.get(name) ?? 0) + count);
      blocks += count;
      if (looks[id]?.boxes.length === 0) invisible += count;
    }
    for (const [name, count] of byName) materials.push({ name, count });
    materials.sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1));

    const visible = parts.flatMap((part) => intersect(part, opts.slices) ?? []);
    inView = enclose(visible);
    if (inView === null) {
      problem = `nothing is left inside --slice (the blocks span ${span(bounds)})`;
    } else {
      const scene = { map, looks, bounds: inView };
      const name = basename(path, extname(path));
      const out = resolve(rootDir, opts.out ?? join("build", "preview", `${name}.png`));
      const draw = (file: string, view: string, make: (w: number, h: number) => Camera): void => {
        const image = renderView(scene, make, opts.width, opts.height);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, encodePng(image.width, image.height, image.rgba));
        images.push({ file, view });
      };
      const { eye, target } = opts;
      if (eye !== undefined && target !== undefined) {
        draw(out, `from ${eye.join(",")} toward ${target.join(",")}`, (w, h) =>
          eyeCamera(eye, target, opts.fov, w, h),
        );
      } else {
        const views: ViewName[] = opts.views.length === 0 ? ["iso"] : opts.views;
        for (const view of views) {
          const extension = extname(out);
          const file =
            views.length === 1
              ? out
              : `${out.slice(0, out.length - extension.length)}-${view}${extension}`;
          draw(file, `${view}: ${describeView(view)}`, (w, h) => viewCamera(view, visible, w, h));
        }
      }
      lap("renderMs");
      if (opts.html !== undefined) {
        html = resolve(rootDir, opts.html);
        const page = renderPage({
          title: `${name} preview`,
          summary: `${plural(blocks, "block")}, ${span(bounds)}`,
          map,
          looks: opts.textures === undefined ? looks : looksOf(palette),
          bounds: inView,
          skipped: result.skipped,
          describe,
        });
        mkdirSync(dirname(html), { recursive: true });
        writeFileSync(html, page);
        lap("htmlMs");
      }
    }
  }

  if (opts.json) {
    const remark = ({ what, why, loc, count }: Remark): object => ({
      what,
      why,
      count,
      ...(loc === undefined ? {} : { file: loc.file, line: loc.line, column: loc.column }),
    });
    print(
      JSON.stringify({
        command: "preview",
        ok: problem === null,
        ...(problem === null ? {} : { error: problem }),
        ran: result.ran,
        world: chosen?.name ?? null,
        otherWorlds: others,
        blocks,
        bounds: chosen?.bounds ?? null,
        materials,
        inView,
        images,
        html,
        skipped: result.skipped.map(remark),
        notes: result.notes.map(remark),
        timings,
      }),
    );
    return problem === null ? 0 : 1;
  }

  const list = (title: string, texts: readonly string[]): void => {
    if (texts.length === 0) return;
    line(`\n${title}`);
    for (const text of texts.slice(0, MAX_LINES)) line(`  ${text}`);
    if (texts.length > MAX_LINES) {
      line(`  … and ${texts.length - MAX_LINES} more (--json lists all)`);
    }
  };
  const total = (remarks: readonly Remark[]): number =>
    remarks.reduce((sum, remark) => sum + remark.count, 0);

  const { ran } = result;
  const shown = ran.slice(0, MAX_LINES).join(", ");
  line(`ran ${ran.length === 0 ? "nothing" : shown}${ran.length > MAX_LINES ? ", …" : ""}`);
  if (chosen !== undefined && chosen.bounds !== null) {
    line(`${plural(blocks, "block")} in world "${chosen.name}", ${span(chosen.bounds)}`);
    if (others.length > 0) line(`also blocks in: ${others.join(", ")} (--world <name>)`);
    list(
      "blocks:",
      materials.map(({ name, count }) => `${thousands(count).padStart(10)}  ${name}`),
    );
  }
  const notes = result.notes.map(describe);
  if (invisible > 0) notes.push(`${plural(invisible, "invisible block")} (barrier, light, …)`);
  list("shown under an assumption:", notes);
  list(`NOT SHOWN: ${plural(total(result.skipped), "statement")}`, result.skipped.map(describe));
  line();
  for (const { file, view } of images) line(`wrote ${shorten(file)} (${view})`);
  if (html !== null) line(`wrote ${shorten(html)} (interactive)`);
  if (problem !== null) {
    console.error(`preview: ${problem}`);
    return 1;
  }
  return 0;
}
