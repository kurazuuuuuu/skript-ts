import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, inflateSync } from "node:zlib";

// Reads blocks straight from a world's region files, so that the
// world migration tests see what really reached the disk — states
// included — without going through the engine that wrote it.
// Written from the published Anvil / NBT format descriptions.

class Nbt {
  private at = 0;
  constructor(private readonly b: Buffer) {}

  root(): Record<string, unknown> {
    this.at = 1;
    this.text();
    return this.value(10) as Record<string, unknown>;
  }

  private skip(n: number): number {
    const from = this.at;
    this.at += n;
    return from;
  }

  private text(): string {
    const n = this.b.readUInt16BE(this.skip(2));
    const from = this.skip(n);
    return this.b.toString("utf8", from, from + n);
  }

  private value(type: number): unknown {
    switch (type) {
      case 1:
        return this.b.readInt8(this.skip(1));
      case 2:
        return this.b.readInt16BE(this.skip(2));
      case 3:
        return this.b.readInt32BE(this.skip(4));
      case 4:
        return this.b.readBigInt64BE(this.skip(8));
      case 5:
        return this.b.readFloatBE(this.skip(4));
      case 6:
        return this.b.readDoubleBE(this.skip(8));
      case 7:
        return this.list(() => 1);
      case 8:
        return this.text();
      case 9:
        return this.list(() => this.b.readUInt8(this.skip(1)));
      case 10: {
        const out: Record<string, unknown> = {};
        for (;;) {
          const t = this.b.readUInt8(this.skip(1));
          if (t === 0) return out;
          const name = this.text();
          out[name] = this.value(t);
        }
      }
      case 11:
        return this.list(() => 3);
      case 12:
        return this.list(() => 4);
      default:
        throw new Error(`unknown NBT tag ${type}`);
    }
  }

  private list(elementType: () => number): unknown[] {
    const type = elementType();
    const n = this.b.readInt32BE(this.skip(4));
    return Array.from({ length: n }, () => this.value(type));
  }
}

interface DiskSection {
  Y: number;
  block_states?: {
    palette: { Name: string; Properties?: Record<string, string> }[];
    data?: bigint[];
  };
}

/** A lookup of block texts ("oak_stairs[facing=north,...]") in one world folder; null where no chunk is saved. */
export function openWorld(worldDir: string): (x: number, y: number, z: number) => string | null {
  const regions = new Map<string, Buffer | null>();
  const chunks = new Map<string, Map<number, DiskSection> | null>();

  const region = (rx: number, rz: number): Buffer | null => {
    const key = `r.${rx}.${rz}.mca`;
    let file = regions.get(key);
    if (file === undefined) {
      const path = join(worldDir, "region", key);
      file = existsSync(path) ? readFileSync(path) : null;
      regions.set(key, file);
    }
    return file;
  };
  const chunk = (cx: number, cz: number): Map<number, DiskSection> | null => {
    const key = `${cx},${cz}`;
    let sections = chunks.get(key);
    if (sections === undefined) {
      sections = null;
      const file = region(cx >> 5, cz >> 5);
      const start =
        file === null || file.length === 0
          ? 0
          : (file.readUInt32BE(((cx & 31) + (cz & 31) * 32) * 4) >>> 8) * 4096;
      if (file !== null && start !== 0) {
        const length = file.readUInt32BE(start) - 1;
        const kind = file.readUInt8(start + 4);
        const raw = file.subarray(start + 5, start + 5 + length);
        if (kind !== 1 && kind !== 2 && kind !== 3) throw new Error(`chunk compression ${kind}`);
        const data = kind === 1 ? gunzipSync(raw) : kind === 2 ? inflateSync(raw) : raw;
        const list = new Nbt(data).root()["sections"] as DiskSection[];
        sections = new Map(list.map((s) => [s.Y, s]));
      }
      chunks.set(key, sections);
    }
    return sections;
  };

  return (x, y, z) => {
    const sections = chunk(x >> 4, z >> 4);
    if (sections === null) return null;
    const states = sections.get(y >> 4)?.block_states;
    if (states === undefined) return "air";
    let index = 0;
    if (states.data !== undefined) {
      const bits = Math.max(4, Math.ceil(Math.log2(states.palette.length)));
      const perLong = Math.floor(64 / bits);
      const cell = ((y & 15) << 8) | ((z & 15) << 4) | (x & 15);
      const long = BigInt.asUintN(64, states.data[Math.floor(cell / perLong)] as bigint);
      index = Number((long >> BigInt((cell % perLong) * bits)) & ((1n << BigInt(bits)) - 1n));
    }
    const block = states.palette[index] as { Name: string; Properties?: Record<string, string> };
    const name = block.Name.replace(/^minecraft:/, "");
    const properties = Object.entries(block.Properties ?? {}).map(([k, v]) => `${k}=${v}`);
    return properties.length === 0 ? name : `${name}[${properties.sort().join(",")}]`;
  };
}

/** Whether a saved block is the wanted one; states the wanted text leaves out are not compared. */
export function sameBlock(saved: string | null, wanted: string): boolean {
  if (saved === null) return false;
  const [savedName, savedStates = ""] = saved.replace("]", "").split("[");
  const [name, states] = wanted.replace("]", "").split("[");
  const have = new Set(savedStates.split(","));
  return savedName === name && (states ?? "").split(",").every((s) => s === "" || have.has(s));
}
