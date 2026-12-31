/**
 * Optional real textures, read from the user's own Minecraft client
 * jar or an unpacked resource pack. Nothing is copied into
 * this project or into the interactive HTML; the textures only
 * color the pixels of the user's PNG.
 */
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from "node:fs";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { decodeTexture } from "./png.js";
import type { BlockState } from "./voxels.js";

export interface Texture {
  width: number;
  /** One square animation frame, RGBA. */
  rgba: Uint8Array;
}

export interface BlockTextures {
  side: Texture;
  top: Texture;
  bottom: Texture;
  /** Has fully transparent pixels, so neighbours show through. */
  cutout: boolean;
  /** Multiplied onto gray textures that the game colors by biome. */
  tint: readonly [r: number, g: number, b: number] | null;
  /** Tint only the top face (grass blocks). */
  tintTopOnly: boolean;
}

/** Reads files below `assets/minecraft/`. */
type ReadAsset = (path: string) => Buffer | null;

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;

/**
 * A minimal zip reader over the central directory (a client jar's
 * local headers do not always carry sizes). Entries are read on
 * demand, so a 30 MB jar costs only its directory.
 */
function openZip(path: string): ReadAsset {
  const size = statSync(path).size;
  const read = (offset: number, length: number): Buffer => {
    const buffer = Buffer.alloc(length);
    const fd = openSync(path, "r");
    try {
      readSync(fd, buffer, 0, length, offset);
    } finally {
      closeSync(fd);
    }
    return buffer;
  };
  const tailStart = Math.max(0, size - 65557);
  const tail = read(tailStart, size - tailStart);
  let end = tail.length - 22;
  while (end >= 0 && tail.readUInt32LE(end) !== END_OF_DIRECTORY) end--;
  if (end < 0) throw new Error(`${path} is not a zip or jar file`);
  const directory = read(tail.readUInt32LE(end + 16), tail.readUInt32LE(end + 12));
  const entries = new Map<string, { offset: number; compressed: number; method: number }>();
  for (let at = 0; at + 46 <= directory.length;) {
    if (directory.readUInt32LE(at) !== DIRECTORY_ENTRY) break;
    const nameLength = directory.readUInt16LE(at + 28);
    const name = directory.toString("utf8", at + 46, at + 46 + nameLength);
    entries.set(name, {
      offset: directory.readUInt32LE(at + 42),
      compressed: directory.readUInt32LE(at + 20),
      method: directory.readUInt16LE(at + 10),
    });
    at += 46 + nameLength + directory.readUInt16LE(at + 30) + directory.readUInt16LE(at + 32);
  }
  if (![...entries.keys()].some((name) => name.startsWith("assets/minecraft/textures/block/"))) {
    throw new Error(`textures: ${path} has no assets/minecraft/textures/block folder`);
  }
  return (asset) => {
    const entry = entries.get(`assets/minecraft/${asset}`);
    if (entry === undefined) return null;
    const header = read(entry.offset, 30);
    const start = entry.offset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
    const data = read(start, entry.compressed);
    return entry.method === 0 ? data : inflateRawSync(data);
  };
}

function openFolder(path: string): ReadAsset {
  const root = [join(path, "assets", "minecraft"), join(path, "minecraft"), path].find((dir) =>
    existsSync(join(dir, "textures", "block")),
  );
  if (root === undefined) {
    throw new Error(`textures: ${path} has no assets/minecraft/textures/block folder`);
  }
  return (asset) => {
    const file = join(root, asset);
    return existsSync(file) ? readFileSync(file) : null;
  };
}

/** The gray textures the game colors by biome, in a plains-like green. */
function tintOf(name: string): BlockTextures["tint"] {
  if (name === "water" || name === "bubble_column") return [0.25, 0.46, 0.89];
  if (name === "birch_leaves") return [0.5, 0.65, 0.33];
  if (name === "spruce_leaves") return [0.38, 0.6, 0.38];
  if (name === "lily_pad") return [0.13, 0.5, 0.19];
  if (
    /^(?:oak|jungle|acacia|dark_oak|mangrove)_leaves$|^(?:potted_|large_)?fern$|^(?:grass_block|vine|short_grass|tall_grass|bush|sugar_cane)$/.test(
      name,
    )
  ) {
    return [0.5, 0.72, 0.33];
  }
  return null;
}

/**
 * Most resource packs replace textures only and leave the models to
 * the game. Many blocks name their textures after themselves; the
 * others (stairs, slabs, ...) keep their plain color.
 */
function slotsByName(name: string): Map<string, string> {
  const block = `block/${name}`;
  return new Map([
    ["side", `${block}_side`],
    ["top", `${block}_top`],
    ["bottom", `${block}_bottom`],
    ["end", `${block}_top`],
    ["all", block],
  ]);
}

type Json = Record<string, unknown>;

export class TextureSource {
  private readonly read: ReadAsset;
  private readonly textures = new Map<string, Texture | null>();

  constructor(path: string) {
    if (!existsSync(path)) throw new Error(`textures: ${path} does not exist`);
    this.read = statSync(path).isDirectory() ? openFolder(path) : openZip(path);
  }

  /** The textures of a block state, or null when the source lacks them. */
  block(state: BlockState): BlockTextures | null {
    const model = this.modelOf(state);
    const slots = model === null ? slotsByName(state.name) : this.slots(model);
    const pick = (...names: string[]): Texture | null => {
      for (const name of names) {
        const path = slots.get(name);
        const texture = path === undefined ? null : this.texture(path);
        if (texture !== null) return texture;
      }
      for (const path of slots.values()) {
        const texture = this.texture(path);
        if (texture !== null) return texture;
      }
      return null;
    };
    const side = pick("side", "north", "all", "wall", "pattern", "texture", "cross", "front");
    const top = pick("top", "up", "end", "all", "pattern", "texture", "cross", "side");
    const bottom = pick("bottom", "down", "end", "all", "texture", "cross", "side");
    if (side === null || top === null || bottom === null) return null;
    const cutout = [side, top, bottom].some(({ rgba }) => {
      for (let i = 3; i < rgba.length; i += 4) if ((rgba[i] as number) < 26) return true;
      return false;
    });
    return {
      side,
      top,
      bottom,
      cutout,
      tint: tintOf(state.name),
      tintTopOnly: state.name === "grass_block",
    };
  }

  private json(path: string): Json | null {
    const data = this.read(path);
    if (data === null) return null;
    try {
      return JSON.parse(data.toString("utf8")) as Json;
    } catch {
      return null;
    }
  }

  /** The first model of the best matching blockstate variant. */
  private modelOf(state: BlockState): string | null {
    const definition = this.json(`blockstates/${state.name}.json`);
    if (definition === null) return null;
    const variants = definition["variants"] as Record<string, unknown> | undefined;
    let chosen: unknown;
    if (variants === undefined) {
      const parts = definition["multipart"] as { apply: unknown }[] | undefined;
      chosen = parts?.[0]?.apply;
    } else {
      const found = Object.entries(variants).find(([key]) =>
        key.split(",").every((pair) => {
          const [name = "", value] = pair.split("=");
          const actual = state.props[name];
          return actual === undefined || actual === value;
        }),
      );
      chosen = (found ?? Object.entries(variants)[0])?.[1];
    }
    if (Array.isArray(chosen)) chosen = chosen[0];
    const model = (chosen as { model?: unknown } | undefined)?.model;
    return typeof model === "string" ? model : null;
  }

  /** Texture slots of a model and its parents, with `#slot` references resolved. */
  private slots(model: string): Map<string, string> {
    const raw = new Map<string, string>();
    let next: unknown = model;
    for (let depth = 0; typeof next === "string" && depth < 10; depth++) {
      const json = this.json(`models/${next.replace(/^minecraft:/, "")}.json`);
      if (json === null) break;
      for (const [slot, value] of Object.entries((json["textures"] ?? {}) as Json)) {
        const path =
          typeof value === "string" ? value : (value as { sprite?: unknown } | null)?.sprite;
        if (typeof path === "string" && !raw.has(slot)) raw.set(slot, path);
      }
      next = json["parent"];
    }
    const out = new Map<string, string>();
    for (const [slot, value] of raw) {
      let path = value;
      for (let hops = 0; path.startsWith("#") && hops < 10; hops++) {
        path = raw.get(path.slice(1)) ?? "";
      }
      if (path !== "" && !path.startsWith("#")) out.set(slot, path);
    }
    return out;
  }

  private texture(path: string): Texture | null {
    const name = path.replace(/^minecraft:/, "");
    const known = this.textures.get(name);
    if (known !== undefined) return known;
    const data = this.read(`textures/${name}.png`);
    const image = data === null ? null : decodeTexture(data);
    // Animated textures stack square frames; the first one stands for all.
    const texture =
      image !== null && image.height >= image.width
        ? { width: image.width, rgba: image.rgba.subarray(0, image.width * image.width * 4) }
        : null;
    this.textures.set(name, texture);
    return texture;
  }
}
