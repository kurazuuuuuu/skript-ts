/**
 * Reads the blocks of a saved world: the region files of a server
 * directory, as 1.21.11 and newer versions write them. Chunks are
 * decoded when they are first asked for.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, inflateSync } from "node:zlib";
import { normalizeBlock } from "./canvas.js";
import type { WorldReader } from "./connect.js";

const RECORD = "skript-ts-world.json";

export interface SavedWorld {
  /** The folder with `region/` in it. */
  blocks: string;
  /** Where the engine records the Ver. */
  record: string;
}

/** Where a server keeps a world. */
export function findWorld(serverDir: string, world: string): SavedWorld {
  const level = levelName(serverDir);
  const main = join(serverDir, level);
  const own = join(serverDir, world);
  const candidates = [
    own,
    // The Nether and the End up to 1.21.11; the record is one level up.
    ...(world === level ? [] : [join(own, "DIM-1"), join(own, "DIM1")]),
    // Newer versions keep every dimension in the folder of the main world.
    join(own, "dimensions", "minecraft", "overworld"),
    ...(world === `${level}_nether` ? [join(main, "dimensions", "minecraft", "the_nether")] : []),
    ...(world === `${level}_the_end` ? [join(main, "dimensions", "minecraft", "the_end")] : []),
    join(main, "dimensions", "minecraft", world),
  ];
  const found = candidates.filter((dir) => existsSync(join(dir, "region")));
  // After an update the old folder may still be there; the newer place counts.
  const folder = found.at(-1);
  if (folder === undefined) {
    throw new Error(`no saved world "${world}" in ${serverDir}`);
  }
  return { blocks: folder, record: join(/DIM-?1$/.test(folder) ? own : folder, RECORD) };
}

function levelName(serverDir: string): string {
  try {
    const text = readFileSync(join(serverDir, "server.properties"), "utf8");
    return /^level-name=(.+)$/m.exec(text)?.[1]?.trim() ?? "world";
  } catch {
    return "world";
  }
}

/** A reader for the blocks in a folder with `region/`, as they were last saved. */
export function readWorld(folder: string): WorldReader {
  const regions = new Map<string, Buffer | null>();
  const chunks = new Map<string, Chunk | null>();
  const regionOf = (rx: number, rz: number): Buffer | null => {
    const name = `r.${rx}.${rz}.mca`;
    let region = regions.get(name);
    if (region === undefined) {
      const path = join(folder, "region", name);
      region = existsSync(path) ? readFileSync(path) : null;
      regions.set(name, region);
    }
    return region;
  };
  return (x, y, z) => {
    const [cx, cz] = [x >> 4, z >> 4];
    const key = `${cx},${cz}`;
    let chunk = chunks.get(key);
    if (chunk === undefined) {
      const region = regionOf(cx >> 5, cz >> 5);
      chunk = region === null ? null : decodeChunk(region, folder, cx, cz);
      chunks.set(key, chunk);
    }
    if (chunk === null) return null;
    const section = chunk.get(y >> 4);
    if (section === undefined) return "air";
    const { palette, data } = section;
    if (data === null) return palette[0] as string;
    return palette[data.at(((y & 15) << 8) | ((z & 15) << 4) | (x & 15))] as string;
  };
}

interface SavedSection {
  palette: string[];
  /** null when the section is one block. */
  data: { at(index: number): number } | null;
}
type Chunk = ReadonlyMap<number, SavedSection>;

const SECTOR = 4096;

function decodeChunk(region: Buffer, folder: string, cx: number, cz: number): Chunk | null {
  if (region.length < SECTOR) return null;
  const location = region.readUInt32BE(((cx & 31) + (cz & 31) * 32) * 4);
  if (location === 0) return null;
  const start = (location >>> 8) * SECTOR;
  const length = region.readUInt32BE(start);
  const kind = region.readUInt8(start + 4);
  // A chunk too large for a region file has a file of its own.
  const packed =
    (kind & 0x80) === 0
      ? region.subarray(start + 5, start + 4 + length)
      : readFileSync(join(folder, "region", `c.${cx}.${cz}.mcc`));
  const root = new NbtReader(unpack(kind & 0x7f, packed)).root();
  const sections = new Map<number, SavedSection>();
  for (const section of (root["sections"] ?? []) as Record<string, NbtValue>[]) {
    const states = section["block_states"] as Record<string, NbtValue> | undefined;
    if (states === undefined) continue;
    const palette = (states["palette"] as NbtValue[]).map(blockText);
    const longs = states["data"] as Buffer | undefined;
    sections.set(section["Y"] as number, {
      palette,
      data: longs === undefined ? null : packedNumbers(longs, palette.length),
    });
  }
  return sections;
}

function unpack(kind: number, packed: Buffer): Buffer {
  if (kind === 1) return gunzipSync(packed);
  if (kind === 2) return inflateSync(packed);
  if (kind === 3) return packed;
  throw new Error(
    "cannot read a world saved with region-file-compression=lz4; set it to deflate and save the world again",
  );
}

/** Palette indexes, as many to a 64-bit number as fit whole. */
function packedNumbers(longs: Buffer, paletteSize: number): { at(index: number): number } {
  const bits = Math.max(4, 32 - Math.clz32(paletteSize - 1));
  const perLong = Math.floor(64 / bits);
  const mask = (1n << BigInt(bits)) - 1n;
  return {
    at: (index) => {
      const long = longs.readBigUInt64BE(Math.floor(index / perLong) * 8);
      return Number((long >> BigInt((index % perLong) * bits)) & mask);
    },
  };
}

/**
 * A palette entry as block text. 1.21.11 writes `{Name, Properties}`;
 * newer versions write a name alone, or `{id, properties}` with only the
 * states that are not the usual ones, either of them wrapped as `{"": value}`
 * in a list that mixes the two.
 */
function blockText(entry: NbtValue): string {
  if (typeof entry === "string") return normalizeBlock(entry);
  const compound = entry as Record<string, NbtValue>;
  if (compound[""] !== undefined) return blockText(compound[""]);
  const states = (compound["Properties"] ?? compound["properties"] ?? {}) as Record<string, string>;
  const written = Object.entries(states).map(([key, value]) => `${key}=${value}`);
  return normalizeBlock(`${(compound["Name"] ?? compound["id"]) as string}[${written.join(",")}]`);
}

/** Numbers that are not needed (longs, arrays of them) stay raw bytes. */
type NbtValue = number | string | Buffer | NbtValue[] | { [key: string]: NbtValue };

class NbtReader {
  private offset = 0;
  constructor(private readonly bytes: Buffer) {}

  root(): Record<string, NbtValue> {
    this.offset = 1;
    this.text();
    return this.value(10) as Record<string, NbtValue>;
  }

  private take(length: number): Buffer {
    const start = this.offset;
    this.offset += length;
    if (this.offset > this.bytes.length) throw new Error("unexpected end of chunk data");
    return this.bytes.subarray(start, this.offset);
  }

  private int(): number {
    return this.take(4).readInt32BE();
  }

  private text(): string {
    return this.take(this.take(2).readUInt16BE()).toString("utf8");
  }

  private value(type: number): NbtValue {
    switch (type) {
      case 1:
        return this.take(1).readInt8();
      case 2:
        return this.take(2).readInt16BE();
      case 3:
        return this.int();
      case 4:
        return this.take(8);
      case 5:
        return this.take(4).readFloatBE();
      case 6:
        return this.take(8).readDoubleBE();
      case 7:
        return this.take(this.int());
      case 8:
        return this.text();
      case 9: {
        const of = this.take(1).readUInt8();
        return Array.from({ length: this.int() }, () => this.value(of));
      }
      case 10: {
        const compound: { [key: string]: NbtValue } = {};
        for (;;) {
          const of = this.take(1).readUInt8();
          if (of === 0) return compound;
          const key = this.text();
          compound[key] = this.value(of);
        }
      }
      case 11:
        return this.take(this.int() * 4);
      case 12:
        return this.take(this.int() * 8);
      default:
        throw new Error(`unknown tag ${type} in chunk data`);
    }
  }
}
