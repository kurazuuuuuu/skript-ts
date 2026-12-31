// Compare the preview of preview-build.ts with a world a server saved,
// and optionally record that world as the fixture:
//
//   1. Start a throwaway Paper server with the engine, an empty flat
//      world and the built preview-build.ts deployed.
//   2. On its console: `forceload add -32 -32 95 47`, then /pvshapes,
//      /pvcommands and /pvjoins, then `save-all flush` and `stop`.
//   3. pnpm exec tsx tests/preview-record.ts <server>/world [--write]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { BUILD_AREA, blockLineOf, digest, previewedLines } from "./preview-build.js";

interface SavedState {
  Name: string;
  Properties?: Record<string, string>;
}
interface SavedSection {
  Y: number;
  block_states?: { palette: SavedState[]; data?: bigint[] };
}

/** The tag tree of a chunk; byte and int arrays, which nothing here needs, are left out. */
function readNbt(bytes: Buffer): unknown {
  let at = 0;
  const take = (size: number): number => {
    at += size;
    return at - size;
  };
  const text = (): string => {
    const length = bytes.readUInt16BE(take(2));
    const start = take(length);
    return bytes.toString("utf8", start, start + length);
  };
  const value = (tag: number): unknown => {
    switch (tag) {
      case 1:
        return bytes.readInt8(take(1));
      case 2:
        return bytes.readInt16BE(take(2));
      case 3:
        return bytes.readInt32BE(take(4));
      case 4:
        return bytes.readBigInt64BE(take(8));
      case 5:
        return bytes.readFloatBE(take(4));
      case 6:
        return bytes.readDoubleBE(take(8));
      case 7:
        return void take(bytes.readInt32BE(take(4)));
      case 8:
        return text();
      case 9: {
        const element = bytes.readInt8(take(1));
        return Array.from({ length: bytes.readInt32BE(take(4)) }, () => value(element));
      }
      case 10: {
        const out: Record<string, unknown> = {};
        for (let next = bytes.readInt8(take(1)); next !== 0; next = bytes.readInt8(take(1))) {
          const name = text();
          out[name] = value(next);
        }
        return out;
      }
      case 11:
        return void take(bytes.readInt32BE(take(4)) * 4);
      case 12:
        return Array.from({ length: bytes.readInt32BE(take(4)) }, () =>
          bytes.readBigUInt64BE(take(8)),
        );
      default:
        throw new Error(`unexpected NBT tag ${tag}`);
    }
  };
  take(1);
  text();
  return value(10);
}

function savedLines(world: string): string[] {
  const { min, max } = BUILD_AREA;
  const out: string[] = [];
  for (const rx of [-1, 0]) {
    for (const rz of [-1, 0]) {
      const file = join(world, "region", `r.${rx}.${rz}.mca`);
      if (!existsSync(file)) continue;
      const region = readFileSync(file);
      for (let chunk = 0; chunk < 1024; chunk++) {
        const start = (region.readUInt32BE(chunk * 4) >>> 8) * 4096;
        if (start === 0) continue;
        const size = region.readUInt32BE(start);
        const { xPos, zPos, sections } = readNbt(
          inflateSync(region.subarray(start + 5, start + 4 + size)),
        ) as { xPos: number; zPos: number; sections: SavedSection[] };
        for (const { Y, block_states: blocks } of sections) {
          if (blocks === undefined) continue;
          const { palette, data } = blocks;
          const bits = Math.max(4, Math.ceil(Math.log2(palette.length)));
          const perLong = Math.floor(64 / bits);
          for (let i = 0; i < 4096; i++) {
            const packed = data?.[Math.floor(i / perLong)] ?? 0n;
            const index = Number(
              (packed >> BigInt((i % perLong) * bits)) & ((1n << BigInt(bits)) - 1n),
            );
            const { Name, Properties = {} } = palette[index] as SavedState;
            const name = Name.replace("minecraft:", "");
            const at = [
              xPos * 16 + (i & 15),
              Y * 16 + (i >> 8),
              zPos * 16 + ((i >> 4) & 15),
            ] as const;
            if (name === "air" || at.some((v, a) => v < min[a as 0] || v > max[a as 0])) continue;
            out.push(blockLineOf(at, name, Properties));
          }
        }
      }
    }
  }
  return out;
}

const [world, write] = process.argv.slice(2);
if (world === undefined) throw new Error("usage: preview-record.ts <world folder> [--write]");
const saved = savedLines(world);
const previewed = previewedLines();
const [savedSet, previewedSet] = [new Set(saved), new Set(previewed)];
const differences = [
  ...saved.filter((line) => !previewedSet.has(line)).map((line) => `server only:  ${line}`),
  ...previewed.filter((line) => !savedSet.has(line)).map((line) => `preview only: ${line}`),
];
console.log(`${saved.length} blocks on the server, ${differences.length} differences`);
for (const line of differences.sort().slice(0, 40)) console.log(line);
if (write === "--write") {
  const file = join(import.meta.dirname, "fixtures", "preview-server.json");
  writeFileSync(file, `${JSON.stringify(digest(saved), null, 2)}\n`);
  console.log(`wrote ${file}`);
}
