/**
 * Fill materials for the preview: the same pure functions of
 * (seed, position) as the engine's Paint.java, so a mix or noise
 * fill shows exactly the blocks the server will place.
 *
 * Paint.java hashes with 64-bit wrapping arithmetic. BigInt would
 * be far too slow for millions of positions, so the 64-bit values
 * are carried here as two 32-bit halves.
 */

/** A 64-bit value under construction; reused to avoid allocation. */
interface U64 {
  hi: number;
  lo: number;
}

/** out = a * b (mod 2^64), with b given as two unsigned halves. */
function mul64(out: U64, aHi: number, aLo: number, bHi: number, bLo: number): void {
  const a0 = aLo & 0xffff;
  const a1 = aLo >>> 16;
  const b0 = bLo & 0xffff;
  const b1 = bLo >>> 16;
  const p00 = a0 * b0;
  const p01 = a0 * b1;
  const p10 = a1 * b0;
  const mid = (p00 >>> 16) + (p01 & 0xffff) + (p10 & 0xffff);
  const high = a1 * b1 + (p01 >>> 16) + (p10 >>> 16) + (mid >>> 16);
  out.lo = ((mid << 16) | (p00 & 0xffff)) >>> 0;
  out.hi = (high + Math.imul(aHi, bLo) + Math.imul(aLo, bHi)) >>> 0;
}

/** Paint.java's mix64: h ^= h>>>30; h *= C1; h ^= h>>>27; h *= C2; h ^= h>>>31. */
function mix64(h: U64): void {
  let hi = h.hi;
  let lo = h.lo;
  lo = (lo ^ ((lo >>> 30) | (hi << 2))) >>> 0;
  hi = (hi ^ (hi >>> 30)) >>> 0;
  mul64(h, hi, lo, 0xbf58476d, 0x1ce4e5b9);
  hi = h.hi;
  lo = h.lo;
  lo = (lo ^ ((lo >>> 27) | (hi << 5))) >>> 0;
  hi = (hi ^ (hi >>> 27)) >>> 0;
  mul64(h, hi, lo, 0x94d049bb, 0x133111eb);
  hi = h.hi;
  lo = h.lo;
  h.lo = (lo ^ ((lo >>> 31) | (hi << 1))) >>> 0;
  h.hi = (hi ^ (hi >>> 31)) >>> 0;
}

const product: U64 = { hi: 0, lo: 0 };

/** One hash step: h = mix64(h + coordinate * C), the coordinate sign-extended to 64 bits. */
function step(h: U64, coordinate: number, cHi: number, cLo: number): void {
  mul64(product, coordinate < 0 ? 0xffffffff : 0, coordinate >>> 0, cHi, cLo);
  const lo = h.lo + product.lo;
  h.hi = (h.hi + product.hi + (lo > 0xffffffff ? 1 : 0)) >>> 0;
  h.lo = lo >>> 0;
  mix64(h);
}

const state: U64 = { hi: 0, lo: 0 };

function hashFrom(seedHi: number, seedLo: number, x: number, y: number, z: number): number {
  state.hi = seedHi;
  state.lo = seedLo;
  mix64(state);
  step(state, x, 0xbf58476d, 0x1ce4e5b9);
  step(state, y, 0x94d049bb, 0x133111eb);
  step(state, z, 0x2545f491, 0x4f6cdd1d);
  // The top 53 bits as a fraction: (h >>> 11) * 2^-53.
  return (state.hi * 0x200000 + (state.lo >>> 11)) * 2 ** -53;
}

/** Java's `(long) double`: truncate, saturate, NaN to 0. */
function toLong(seed: number): bigint {
  if (Number.isNaN(seed)) return 0n;
  if (seed >= 2 ** 63) return 2n ** 63n - 1n;
  if (seed <= -(2 ** 63)) return -(2n ** 63n);
  return BigInt(Math.trunc(seed));
}

const smooth = (t: number): number => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * Paint.java's 3D value noise as a sampler for one seed and scale.
 * Neighbouring positions share a lattice cell, so the eight corner
 * values of the last cell are kept.
 */
export function noiseSampler(
  seed: number,
  scale: number,
): (x: number, y: number, z: number) => number {
  const lattice = seededHash(seed);
  const c = new Float64Array(8);
  let cellX = NaN;
  let cellY = NaN;
  let cellZ = NaN;
  return (x, y, z) => {
    const gx = x / scale;
    const gy = y / scale;
    const gz = z / scale;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const z0 = Math.floor(gz);
    if (x0 !== cellX || y0 !== cellY || z0 !== cellZ) {
      for (let i = 0; i < 8; i++) {
        c[i] = lattice(x0 + (i & 1), y0 + ((i >> 1) & 1), z0 + (i >> 2));
      }
      cellX = x0;
      cellY = y0;
      cellZ = z0;
    }
    const ux = smooth(gx - x0);
    const uy = smooth(gy - y0);
    const uz = smooth(gz - z0);
    const at = (i: number): number => c[i] as number;
    return lerp(
      lerp(lerp(at(0), at(1), ux), lerp(at(2), at(3), ux), uy),
      lerp(lerp(at(4), at(5), ux), lerp(at(6), at(7), ux), uy),
      uz,
    );
  };
}

/** Paint.java's hash(seed, x, y, z), mapped into [0, 1) by its unit(). */
export function seededHash(seed: number): (x: number, y: number, z: number) => number {
  const start = BigInt.asUintN(64, toLong(seed) + 0x9e3779b97f4a7c15n);
  const hi = Number(start >> 32n);
  const lo = Number(start & 0xffffffffn);
  return (x, y, z) => hashFrom(hi, lo, x, y, z);
}

/** A fill: the state id for a position, or -1 to leave the block alone. */
export interface Fill {
  pick(x: number, y: number, z: number): number;
  /** Set when every position gets this id, which allows bulk writes. */
  uniform?: number;
}

export function uniformFill(id: number): Fill {
  return { pick: () => id, uniform: id };
}

export function mixFill(parts: readonly { id: number; weight: number }[], seed: number): Fill {
  const hash = seededHash(seed);
  let total = 0;
  for (const part of parts) total += part.weight;
  const last = (parts[parts.length - 1] as { id: number }).id;
  return {
    pick(x, y, z) {
      let u = hash(x, y, z) * total;
      for (const part of parts) {
        u -= part.weight;
        if (u < 0) return part.id;
      }
      return last;
    },
  };
}

export function noiseFill(
  base: number,
  spot: number,
  scale: number,
  amount: number,
  seed: number,
): Fill {
  const noise = noiseSampler(seed, scale);
  const threshold = 1 - Math.max(0, Math.min(1, amount));
  return { pick: (x, y, z) => (noise(x, y, z) >= threshold ? spot : base) };
}
