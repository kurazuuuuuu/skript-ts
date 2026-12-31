/**
 * The seeded position hash and value noise of the engine's world
 * paint (engine/.../Paint.java), so a mix or noise fill picks the
 * same material on the canvas as paint() does on the server.
 *
 * The engine works on wrapping 64-bit longs. BigInt is far too slow
 * for tens of millions of blocks, so a long is kept here as two
 * 32-bit halves in module variables (`hi`, `lo`).
 */
let hi = 0;
let lo = 0;

/** (hi, lo) *= (bh, bl), modulo 2^64. */
function mul(bh: number, bl: number): void {
  const a0 = lo & 0xffff;
  const a1 = lo >>> 16;
  const b0 = bl & 0xffff;
  const b1 = bl >>> 16;
  const mid = a1 * b0 + ((a0 * b0) >>> 16);
  const mid2 = a0 * b1 + (mid & 0xffff);
  const high = a1 * b1 + Math.floor(mid / 0x10000) + Math.floor(mid2 / 0x10000);
  const newHi = (high + Math.imul(hi, bl) + Math.imul(lo, bh)) | 0;
  lo = Math.imul(lo, bl);
  hi = newHi;
}

/** (hi, lo) += (bh, bl), modulo 2^64. */
function add(bh: number, bl: number): void {
  const sum = (lo >>> 0) + (bl >>> 0);
  hi = (hi + bh + (sum > 0xffffffff ? 1 : 0)) | 0;
  lo = sum | 0;
}

/** (hi, lo) ^= (hi, lo) >>> n, for 0 < n < 32. */
function xorShift(n: number): void {
  const l = (lo >>> n) | (hi << (32 - n));
  const h = hi >>> n;
  lo ^= l;
  hi ^= h;
}

function mix64(): void {
  xorShift(30);
  mul(0xbf58476d, 0x1ce4e5b9);
  xorShift(27);
  mul(0x94d049bb, 0x133111eb);
  xorShift(31);
}

/** Fold one signed 32-bit coordinate, times a 64-bit constant, into the running hash. */
function fold(v: number, ch: number, cl: number): void {
  const h = hi;
  const l = lo;
  hi = v < 0 ? -1 : 0;
  lo = v | 0;
  mul(ch, cl);
  add(h, l);
  mix64();
}

/** A seed split into the two halves of a long. */
export interface Seed {
  hi: number;
  lo: number;
}

/** Java's conversion to a long, as in the engine: truncate, and stop at the ends of the range. */
export function seedOf(value: number): Seed {
  const n =
    value >= 2 ** 63
      ? 2n ** 63n - 1n
      : value <= -(2 ** 63)
        ? -(2n ** 63n)
        : BigInt(Math.trunc(value));
  return { hi: Number(BigInt.asIntN(32, n >> 32n)), lo: Number(BigInt.asIntN(32, n)) };
}

/** The position hash mapped into [0, 1). */
export function unitAt(seed: Seed, x: number, y: number, z: number): number {
  hi = seed.hi;
  lo = seed.lo;
  add(0x9e3779b9, 0x7f4a7c15);
  mix64();
  fold(x, 0xbf58476d, 0x1ce4e5b9);
  fold(y, 0x94d049bb, 0x133111eb);
  fold(z, 0x2545f491, 0x4f6cdd1d);
  return ((hi >>> 0) * 0x200000 + (lo >>> 11)) / 0x20000000000000;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 3D value noise at a block position, in [0, 1). */
export function noiseAt(seed: Seed, x: number, y: number, z: number, scale: number): number {
  const gx = x / scale;
  const gy = y / scale;
  const gz = z / scale;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const z0 = Math.floor(gz);
  const ux = smooth(gx - x0);
  const uy = smooth(gy - y0);
  const uz = smooth(gz - z0);
  const row = (y: number, z: number): number =>
    lerp(unitAt(seed, x0, y, z), unitAt(seed, x0 + 1, y, z), ux);
  return lerp(
    lerp(row(y0, z0), row(y0 + 1, z0), uy),
    lerp(row(y0, z0 + 1), row(y0 + 1, z0 + 1), uy),
    uz,
  );
}
