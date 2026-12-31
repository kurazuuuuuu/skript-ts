/**
 * Paint shapes as sets of block positions, by the rules of the
 * engine's Paint.java (membership tests, rounding, the layer count
 * of a cylinder), and the write that applies a fill to one.
 */
import { MAX_Y, MIN_Y, inWorld, type VoxelMap } from "./voxels.js";
import type { Fill } from "./fill.js";

export type Point = readonly [x: number, y: number, z: number];

export type Shape =
  | { kind: "cuboid"; from: Point; to: Point }
  | { kind: "sphere"; center: Point; radius: number }
  | { kind: "cylinder"; center: Point; radius: number; height: number }
  | { kind: "line"; from: Point; to: Point };

/** Java's Math.round: halves go toward positive infinity. */
export function javaRound(value: number): number {
  return Math.floor(value + 0.5);
}

/** The number of positions a walk over the shape's box visits: its cost. */
export function walkSize(shape: Shape): number {
  switch (shape.kind) {
    case "cuboid":
      return shape.from.reduce((n, a, i) => n * (Math.abs(a - (shape.to[i] as number)) + 1), 1);
    case "sphere":
      return shape.radius < 0 ? 0 : (2 * Math.ceil(shape.radius) + 1) ** 3;
    case "cylinder":
      return shape.radius < 0 || shape.height <= 0
        ? 0
        : (2 * Math.ceil(shape.radius) + 1) ** 2 * Math.max(1, javaRound(shape.height));
    case "line":
      return Math.max(...shape.from.map((a, i) => Math.abs(a - (shape.to[i] as number)))) + 1;
  }
}

/** Visit every position of the shape. */
export function forEachPosition(
  shape: Shape,
  visit: (x: number, y: number, z: number) => void,
): void {
  switch (shape.kind) {
    case "cuboid": {
      const [lo, hi] = corners(shape.from, shape.to);
      for (let x = lo[0]; x <= hi[0]; x++) {
        for (let y = lo[1]; y <= hi[1]; y++) {
          for (let z = lo[2]; z <= hi[2]; z++) visit(x, y, z);
        }
      }
      return;
    }
    case "sphere": {
      const { radius, center } = shape;
      if (radius < 0) return;
      const bound = Math.ceil(radius);
      const r2 = radius * radius;
      for (let dx = -bound; dx <= bound; dx++) {
        for (let dy = -bound; dy <= bound; dy++) {
          for (let dz = -bound; dz <= bound; dz++) {
            if (dx * dx + dy * dy + dz * dz <= r2) {
              visit(center[0] + dx, center[1] + dy, center[2] + dz);
            }
          }
        }
      }
      return;
    }
    case "cylinder": {
      const { radius, height, center } = shape;
      if (radius < 0 || height <= 0) return;
      const levels = Math.max(1, javaRound(height));
      const bound = Math.ceil(radius);
      const r2 = radius * radius;
      for (let dx = -bound; dx <= bound; dx++) {
        for (let dz = -bound; dz <= bound; dz++) {
          if (dx * dx + dz * dz > r2) continue;
          for (let dy = 0; dy < levels; dy++) visit(center[0] + dx, center[1] + dy, center[2] + dz);
        }
      }
      return;
    }
    case "line": {
      const [ax, ay, az] = shape.from;
      const dx = shape.to[0] - ax;
      const dy = shape.to[1] - ay;
      const dz = shape.to[2] - az;
      const steps = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
      if (steps === 0) return visit(ax, ay, az);
      for (let i = 0; i <= steps; i++) {
        visit(
          ax + javaRound((dx * i) / steps),
          ay + javaRound((dy * i) / steps),
          az + javaRound((dz * i) / steps),
        );
      }
    }
  }
}

export function corners(a: Point, b: Point): [[number, number, number], [number, number, number]] {
  return [
    [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])],
    [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])],
  ];
}

/** What a paint did beyond the blocks it wrote. */
export interface PaintOutcome {
  /** Positions above or below the build height, which a server ignores. */
  outside: number;
  /** With `replaceOnly`: positions nothing in the preview had written yet. */
  assumedAir: number;
}

/**
 * Paint.java's apply(): write the fill's material at every position,
 * restricted to positions holding `replaceOnly` when given, and
 * leaving a block that already is of the picked type untouched (its
 * block state survives, as it does in the engine).
 */
export function paintShape(
  map: VoxelMap,
  shape: Shape,
  fill: Fill,
  replaceOnly: number | null,
): PaintOutcome {
  const materials = map.palette.materials;
  const outcome: PaintOutcome = { outside: 0, assumedAir: 0 };
  if (shape.kind === "cuboid" && fill.uniform !== undefined) {
    paintBox(map, shape, fill.uniform, replaceOnly, outcome);
    return outcome;
  }
  forEachPosition(shape, (x, y, z) => {
    if (!inWorld(x, y, z)) {
      outcome.outside++;
      return;
    }
    const current = map.get(x, y, z);
    if (replaceOnly !== null) {
      if (current === 0) outcome.assumedAir++;
      if (materials[current] !== replaceOnly) return;
    }
    const id = fill.pick(x, y, z);
    if (id < 0) return;
    if (current !== 0 && materials[current] === materials[id]) return;
    map.set(x, y, z, id);
  });
  return outcome;
}

/** The uniform cuboid, section by section: by far the most common large write. */
function paintBox(
  map: VoxelMap,
  shape: { from: Point; to: Point },
  id: number,
  replaceOnly: number | null,
  outcome: PaintOutcome,
): void {
  const [lo, hi] = corners(shape.from, shape.to);
  const area = (hi[0] - lo[0] + 1) * (hi[2] - lo[2] + 1);
  const height = hi[1] - lo[1] + 1;
  lo[1] = Math.max(lo[1], MIN_Y);
  hi[1] = Math.min(hi[1], MAX_Y);
  outcome.outside += area * (height - Math.max(0, hi[1] - lo[1] + 1));
  if (id < 0) return;
  const materials = map.palette.materials;
  const material = materials[id];
  for (let cy = lo[1] >> 4; cy <= hi[1] >> 4; cy++) {
    for (let cz = lo[2] >> 4; cz <= hi[2] >> 4; cz++) {
      for (let cx = lo[0] >> 4; cx <= hi[0] >> 4; cx++) {
        const { data } = map.sectionForWrite(cx, cy, cz);
        const x0 = Math.max(lo[0] - cx * 16, 0);
        const x1 = Math.min(hi[0] - cx * 16, 15);
        for (let y = Math.max(lo[1] - cy * 16, 0); y <= Math.min(hi[1] - cy * 16, 15); y++) {
          for (let z = Math.max(lo[2] - cz * 16, 0); z <= Math.min(hi[2] - cz * 16, 15); z++) {
            const row = (y << 8) | (z << 4);
            for (let i = row | x0; i <= (row | x1); i++) {
              const current = data[i] as number;
              if (replaceOnly !== null) {
                if (current === 0) outcome.assumedAir++;
                if (materials[current] !== replaceOnly) continue;
              }
              if (current === 0 || materials[current] !== material) data[i] = id;
            }
          }
        }
      }
    }
  }
}
