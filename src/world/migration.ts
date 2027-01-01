/**
 * World migrations: the difference between two finished worlds, as a
 * file. docs/world-migration.md describes the format; the engine's
 * WorldPatch.java reads the same files.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import type { OutsideBlock } from "./connect.js";
import { SECTION_CELLS, WorldCanvas, sectionCoords, sectionKey, type Section } from "./canvas.js";

const MAGIC = Buffer.from("STSWLD1\n", "latin1");
/** With `outside`: an engine that does not know it must not apply the file. */
const MAGIC_OUTSIDE = Buffer.from("STSWLD2\n", "latin1");
const HASH_BYTES = 32;
export const MIGRATION_EXTENSION = ".stsworld";

/** The JSON header inside a migration file. */
export interface MigrationHeader {
  version: number;
  name: string;
  /** Hash of the previous Ver.'s file; empty for Ver.1. */
  parent: string;
  /** Cells this migration writes. */
  changed: number;
  /** Block texts used by `pairs`. */
  palette: string[];
  /** `[before, after]` palette indexes. Runs refer to them from 1 on; 0 is "leave alone". */
  pairs: [before: number, after: number][];
  /**
   * Only when the Ver. was made with the blocks of the server in view:
   * the pairs (from 1 on) of blocks outside the drawing that join it.
   * They are written like the others, but stay unmanaged.
   */
  outside?: number[];
}

export interface Migration extends MigrationHeader {
  /** Hash of the file's contents, which covers `parent` and so the whole history. */
  hash: string;
  /** The chunk / section / run stream. */
  cells: Uint8Array;
}

export interface MigrationFile extends Migration {
  path: string;
}

class ByteWriter {
  private bytes = new Uint8Array(256);
  length = 0;

  private reserve(count: number): void {
    if (this.length + count <= this.bytes.length) return;
    const grown = new Uint8Array(Math.max(this.bytes.length * 2, this.length + count));
    grown.set(this.view());
    this.bytes = grown;
  }

  varint(value: number): void {
    this.reserve(5);
    let v = value >>> 0;
    while (v > 0x7f) {
      this.bytes[this.length++] = (v & 0x7f) | 0x80;
      v >>>= 7;
    }
    this.bytes[this.length++] = v;
  }

  signed(value: number): void {
    this.varint((value << 1) ^ (value >> 31));
  }

  append(other: ByteWriter): void {
    this.reserve(other.length);
    this.bytes.set(other.view(), this.length);
    this.length += other.length;
  }

  view(): Uint8Array {
    return this.bytes.subarray(0, this.length);
  }
}

class ByteReader {
  offset = 0;
  constructor(private readonly bytes: Uint8Array) {}

  varint(): number {
    let value = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const byte = this.bytes[this.offset++];
      if (byte === undefined) throw new Error("unexpected end of data");
      value |= (byte & 0x7f) << shift;
      if (byte < 0x80) return value >>> 0;
    }
    throw new Error("malformed number");
  }

  signed(): number {
    const v = this.varint();
    return (v >>> 1) ^ -(v & 1);
  }

  get atEnd(): boolean {
    return this.offset === this.bytes.length;
  }
}

/**
 * The migration from `previous` to `next`, or null when nothing
 * differs. A cell drawn for the first time is always written, whatever
 * its base: the real world may hold anything there. A cell no longer
 * drawn goes back to its base block, and stays managed. `outside` are
 * the blocks to change that are not drawn.
 */
export function diffWorlds(
  previous: WorldCanvas,
  next: WorldCanvas,
  meta: { version: number; name: string; parent: string },
  outside?: readonly OutsideBlock[],
): Omit<Migration, "hash"> | null {
  const palette: string[] = [];
  const paletteIds = new Map<string, number>();
  const blockId = (name: string): number => {
    let id = paletteIds.get(name);
    if (id === undefined) {
      id = palette.push(name) - 1;
      paletteIds.set(name, id);
    }
    return id;
  };
  const pairs: [number, number][] = [];
  const pairIds = new Map<string, number>();
  const pairId = (before: string, after: string): number => {
    const key = `${before}>${after}`;
    let id = pairIds.get(key);
    if (id === undefined) {
      id = pairs.push([blockId(before), blockId(after)]);
      pairIds.set(key, id);
    }
    return id;
  };
  const outsidePairs = new Map<number, Map<number, number>>();
  const outsideIds = new Map<string, number>();
  for (const { x, y, z, before, after } of outside ?? []) {
    // Never one of pairId's: replay tells them apart by their number.
    const name = `${before}>${after}`;
    const id = outsideIds.get(name) ?? pairs.push([blockId(before), blockId(after)]);
    outsideIds.set(name, id);
    const key = sectionKey(x >> 4, y >> 4, z >> 4);
    const cells = outsidePairs.get(key) ?? new Map<number, number>();
    outsidePairs.set(key, cells.set(((y & 15) << 8) | ((z & 15) << 4) | (x & 15), id));
  }
  const keys = new Set([
    ...previous.sectionMap.keys(),
    ...next.sectionMap.keys(),
    ...outsidePairs.keys(),
  ]);
  const sections = [...keys].map((key) => ({ key, at: sectionCoords(key) }));
  // Region by region, so that neighbouring chunks load together.
  sections.sort(
    ({ at: a }, { at: b }) =>
      (a[0] >> 5) - (b[0] >> 5) ||
      (a[2] >> 5) - (b[2] >> 5) ||
      a[0] - b[0] ||
      a[2] - b[2] ||
      a[1] - b[1],
  );

  const chunks: { sx: number; sz: number; count: number; body: ByteWriter }[] = [];
  let changed = 0;
  for (const { key, at } of sections) {
    const [sx, sy, sz] = at;
    const from: Section = previous.sectionMap.get(key) ?? 0;
    const to: Section = next.sectionMap.get(key) ?? 0;
    const outsideHere = outsidePairs.get(key);
    const runs: number[] = [];
    let sectionChanged = 0;
    let runId = -1;
    let runLength = 0;
    let lastP = -1;
    let lastN = -1;
    let lastBase = "";
    let lastId = 0;
    for (let i = 0; i < SECTION_CELLS; i++) {
      const p = typeof from === "number" ? from : (from[i] as number);
      const n = typeof to === "number" ? to : (to[i] as number);
      // An undrawn side (0) stands for the base block of the position.
      const base =
        (p === 0) === (n === 0)
          ? ""
          : next.baseAt(sx * 16 + (i & 15), sy * 16 + (i >> 8), sz * 16 + ((i >> 4) & 15));
      if (p !== lastP || n !== lastN || base !== lastBase) {
        const before = p === 0 ? base : (previous.palette[p] as string);
        const after = n === 0 ? base : (next.palette[n] as string);
        lastId = before === after && (p !== 0 || n === 0) ? 0 : pairId(before, after);
        lastP = p;
        lastN = n;
        lastBase = base;
      }
      const id = outsideHere?.get(i) ?? lastId;
      if (id !== 0) sectionChanged++;
      if (id === runId) {
        runLength++;
      } else {
        if (runLength > 0) runs.push(runId, runLength);
        runId = id;
        runLength = 1;
      }
    }
    runs.push(runId, runLength);
    if (sectionChanged === 0) continue;
    changed += sectionChanged;
    let chunk = chunks[chunks.length - 1];
    if (chunk === undefined || chunk.sx !== sx || chunk.sz !== sz) {
      chunk = { sx, sz, count: 0, body: new ByteWriter() };
      chunks.push(chunk);
    }
    chunk.count++;
    chunk.body.signed(sy);
    for (const v of runs) chunk.body.varint(v);
  }
  if (changed === 0) return null;

  const out = new ByteWriter();
  out.varint(chunks.length);
  for (const chunk of chunks) {
    out.signed(chunk.sx);
    out.signed(chunk.sz);
    out.varint(chunk.count);
    out.append(chunk.body);
  }
  const made = { ...meta, changed, palette, pairs, cells: out.view() };
  return outside === undefined ? made : { ...made, outside: [...outsideIds.values()] };
}

/** The file for a migration: magic, SHA-256 of the rest, gzip of (header length, header JSON, cells). */
export function encodeMigration(migration: Omit<Migration, "hash">): Buffer {
  const { version, name, parent, changed, palette, pairs, outside, cells } = migration;
  const header: MigrationHeader = { version, name, parent, changed, palette, pairs };
  if (outside !== undefined) header.outside = outside;
  const json = Buffer.from(JSON.stringify(header), "utf8");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(json.length);
  const body = gzipSync(Buffer.concat([length, json, cells]), { level: 9 });
  const magic = outside === undefined ? MAGIC : MAGIC_OUTSIDE;
  return Buffer.concat([magic, createHash("sha256").update(body).digest(), body]);
}

export function decodeMigration(file: Uint8Array): Migration {
  const bytes = Buffer.from(file.buffer, file.byteOffset, file.byteLength);
  const start = MAGIC.length + HASH_BYTES;
  const magic = bytes.subarray(0, MAGIC.length);
  if (bytes.length < start || !(magic.equals(MAGIC) || magic.equals(MAGIC_OUTSIDE))) {
    throw new Error("not a world migration file, or cut short");
  }
  const body = bytes.subarray(start);
  const hash = createHash("sha256").update(body).digest("hex");
  if (hash !== bytes.subarray(MAGIC.length, start).toString("hex")) {
    throw new Error("the contents are not what was made (edited or damaged)");
  }
  const raw = gunzipSync(body);
  const cellsAt = 4 + raw.readUInt32BE(0);
  const header = JSON.parse(raw.toString("utf8", 4, cellsAt)) as MigrationHeader;
  return { ...header, hash, cells: raw.subarray(cellsAt) };
}

/** Bring a canvas from the Ver. before `migration` to that Ver. */
export function replay(canvas: WorldCanvas, migration: Migration): void {
  const after = migration.pairs.map(([, a]) => canvas.idOf(migration.palette[a] as string));
  const outside = new Set(migration.outside);
  const reader = new ByteReader(migration.cells);
  for (let chunks = reader.varint(); chunks > 0; chunks--) {
    const sx = reader.signed();
    const sz = reader.signed();
    for (let count = reader.varint(); count > 0; count--) {
      const key = sectionKey(sx, reader.signed(), sz);
      let section = canvas.sectionMap.get(key) ?? 0;
      for (let i = 0; i < SECTION_CELLS;) {
        const pair = reader.varint();
        const length = reader.varint();
        if (length === 0 || i + length > SECTION_CELLS || pair > after.length) {
          throw new Error("malformed block runs");
        }
        if (pair !== 0 && !outside.has(pair)) {
          const id = after[pair - 1] as number;
          if (length === SECTION_CELLS) {
            section = id;
          } else {
            if (typeof section === "number") {
              section = new Uint16Array(SECTION_CELLS).fill(section);
            }
            section.fill(id, i, i + length);
          }
        }
        i += length;
      }
      canvas.setSection(key, section);
    }
  }
  if (!reader.atEnd) throw new Error("extra data after the last chunk");
}

/** Every Ver. in a migrations directory, checked to be one unbroken history. */
export function loadHistory(dir: string): MigrationFile[] {
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(MIGRATION_EXTENSION))
    .map((f) => ({ f, version: Number(/^\d+/.exec(f)?.[0] ?? NaN) }))
    .sort((a, b) => a.version - b.version);
  let parent = "";
  return files.map(({ f, version }, i) => {
    const path = join(dir, f);
    const expected = i + 1;
    if (version !== expected) {
      throw new Error(
        `${dir}: the file for Ver.${expected} is missing, or a number is used twice (found ${f})`,
      );
    }
    let migration: Migration;
    try {
      migration = decodeMigration(readFileSync(path));
    } catch (err) {
      throw new Error(`${path}: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (migration.version !== version) {
      throw new Error(`${path}: this is Ver.${migration.version} inside`);
    }
    if (migration.parent !== parent) {
      throw new Error(`${path}: made from a different Ver.${version - 1} than the one here`);
    }
    parent = migration.hash;
    return { ...migration, path };
  });
}

/** Write a migration as the newest file of a directory. Never overwrites. */
export function writeMigration(dir: string, migration: Omit<Migration, "hash">): MigrationFile {
  const slug = migration.name
    .replace(/[^\p{L}\p{N}_-]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const number = String(migration.version).padStart(4, "0");
  const path = join(dir, `${number}${slug === "" ? "" : `-${slug}`}${MIGRATION_EXTENSION}`);
  const bytes = encodeMigration(migration);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path, bytes, { flag: "wx" });
  return { ...decodeMigration(bytes), path };
}
