/**
 * World migrations: the difference between two finished worlds, as a
 * file. docs/world-migration.md describes the format; the engine's
 * WorldPatch.java reads the same files.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { SECTION_CELLS, WorldCanvas, sectionCoords, sectionKey, type Section } from "./canvas.js";

const MAGIC = Buffer.from("STSWLD1\n", "latin1");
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
 * drawn goes back to its base block, and stays managed.
 */
export function diffWorlds(
  previous: WorldCanvas,
  next: WorldCanvas,
  meta: { version: number; name: string; parent: string },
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
  const keys = new Set([...previous.sectionMap.keys(), ...next.sectionMap.keys()]);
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
      if (lastId !== 0) sectionChanged++;
      if (lastId === runId) {
        runLength++;
      } else {
        if (runLength > 0) runs.push(runId, runLength);
        runId = lastId;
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
  return { ...meta, changed, palette, pairs, cells: out.view() };
}

/** The file for a migration: magic, SHA-256 of the rest, gzip of (header length, header JSON, cells). */
export function encodeMigration(migration: Omit<Migration, "hash">): Buffer {
  const { version, name, parent, changed, palette, pairs, cells } = migration;
  const header: MigrationHeader = { version, name, parent, changed, palette, pairs };
  const json = Buffer.from(JSON.stringify(header), "utf8");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(json.length);
  const body = gzipSync(Buffer.concat([length, json, cells]), { level: 9 });
  return Buffer.concat([MAGIC, createHash("sha256").update(body).digest(), body]);
}

export function decodeMigration(file: Uint8Array): Migration {
  const bytes = Buffer.from(file.buffer, file.byteOffset, file.byteLength);
  const start = MAGIC.length + HASH_BYTES;
  if (bytes.length < start || !bytes.subarray(0, MAGIC.length).equals(MAGIC)) {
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
        if (pair !== 0) {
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
