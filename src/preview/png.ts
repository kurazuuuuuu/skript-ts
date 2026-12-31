/**
 * PNG decoding for block textures. Client jars store many textures as
 * grayscale or with fewer than 8 bits per sample, which the pack
 * importer's decoder (../pngdecode.ts) rejects on purpose; this one
 * reads every non-interlaced image of up to 8 bits per sample.
 */
import { inflateSync } from "node:zlib";

export interface DecodedImage {
  width: number;
  height: number;
  rgba: Uint8Array;
}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Samples per pixel by color type. */
const CHANNELS: Readonly<Record<number, number>> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/** Decode to RGBA, or null for an image this decoder does not read. */
export function decodeTexture(png: Buffer): DecodedImage | null {
  if (png.length < 33 || !png.subarray(0, 8).equals(SIGNATURE)) return null;
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const bits = png[24] as number;
  const colorType = png[25] as number;
  const channels = CHANNELS[colorType];
  if (channels === undefined || bits > 8 || png[28] !== 0) return null;

  let palette = Buffer.alloc(0);
  let transparency = Buffer.alloc(0);
  const compressed: Buffer[] = [];
  for (let at = 8; at + 12 <= png.length;) {
    const length = png.readUInt32BE(at);
    const type = png.toString("latin1", at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + length);
    if (type === "PLTE") palette = Buffer.from(data);
    else if (type === "tRNS") transparency = Buffer.from(data);
    else if (type === "IDAT") compressed.push(data);
    at += length + 12;
  }

  const stride = Math.ceil((width * channels * bits) / 8);
  const rows = inflateSync(Buffer.concat(compressed));
  if (rows.length < (stride + 1) * height) return null;
  unfilter(rows, stride, height, Math.max(1, (channels * bits) >> 3));

  const rgba = new Uint8Array(width * height * 4);
  const max = 2 ** bits - 1;
  const sample = [0, 0, 0, 0];
  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1) + 1;
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < channels; c++) {
        const bit = (x * channels + c) * bits;
        const byte = rows[row + (bit >> 3)] as number;
        sample[c] = (byte >> (8 - bits - (bit & 7))) & max;
      }
      const [first = 0, second = 0, third = 0, fourth = 0] = sample;
      const out = (y * width + x) * 4;
      if (colorType === 3) {
        for (let c = 0; c < 3; c++) rgba[out + c] = palette[first * 3 + c] ?? 0;
        rgba[out + 3] = transparency[first] ?? 255;
        continue;
      }
      const gray = channels < 3;
      const scale = 255 / max;
      rgba[out] = first * scale;
      rgba[out + 1] = (gray ? first : second) * scale;
      rgba[out + 2] = (gray ? first : third) * scale;
      // Without an alpha channel, tRNS names the one color that is clear.
      const key =
        transparency.length >= channels * 2 &&
        first === transparency.readUInt16BE(0) &&
        (gray ||
          (second === transparency.readUInt16BE(2) && third === transparency.readUInt16BE(4)));
      if (colorType === 4) rgba[out + 3] = second * scale;
      else if (colorType === 6) rgba[out + 3] = fourth * scale;
      else rgba[out + 3] = key ? 0 : 255;
    }
  }
  return { width, height, rgba };
}

/** Undo the per-row filters in place; each row starts with its filter's number. */
function unfilter(rows: Buffer, stride: number, height: number, pixelBytes: number): void {
  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1) + 1;
    const filter = rows[row - 1] as number;
    for (let i = 0; i < stride; i++) {
      const at = row + i;
      const left = i >= pixelBytes ? (rows[at - pixelBytes] as number) : 0;
      const up = y > 0 ? (rows[at - stride - 1] as number) : 0;
      const corner = y > 0 && i >= pixelBytes ? (rows[at - stride - 1 - pixelBytes] as number) : 0;
      let predicted = 0;
      if (filter === 1) predicted = left;
      else if (filter === 2) predicted = up;
      else if (filter === 3) predicted = (left + up) >> 1;
      else if (filter === 4) {
        const guess = left + up - corner;
        const toLeft = Math.abs(guess - left);
        const toUp = Math.abs(guess - up);
        const toCorner = Math.abs(guess - corner);
        predicted = toLeft <= toUp && toLeft <= toCorner ? left : toUp <= toCorner ? up : corner;
      }
      rows[at] = ((rows[at] as number) + predicted) & 255;
    }
  }
}
