/** Where a preview is seen from. Screen x grows right, screen y grows down. */
import type { Bounds } from "./voxels.js";

export type Vec3 = readonly [x: number, y: number, z: number];

/**
 * A pixel's ray is `origin + t * direction`, both linear in the
 * pixel position. A parallel camera moves the origin, a perspective
 * one the direction; the renderer needs no other distinction.
 */
export interface Camera {
  /** Ray origin at pixel (0, 0), and its change per pixel right and down. */
  origin: Vec3;
  originX: Vec3;
  originY: Vec3;
  /** Ray direction at pixel (0, 0), and its change per pixel. */
  direction: Vec3;
  directionX: Vec3;
  directionY: Vec3;
  /** The direction the camera looks in, and its right side. */
  forward: Vec3;
  right: Vec3;
  up: Vec3;
  /** Pixels per block, at distance `t` for a perspective camera. */
  blockPixels(t: number): number;
  /** Pixel coordinates and distance of a point; distance <= 0 is behind the camera. */
  project(p: Vec3): [px: number, py: number, t: number];
  perspective: boolean;
}

/** Named views, by the side the camera stands on. */
export const VIEWS = {
  iso: [-1, -1, -1],
  "iso-se": [-1, -1, -1],
  "iso-sw": [1, -1, -1],
  "iso-ne": [-1, -1, 1],
  "iso-nw": [1, -1, 1],
  north: [0, 0, 1],
  south: [0, 0, -1],
  east: [-1, 0, 0],
  west: [1, 0, 0],
  top: [0, -1, 0],
} as const satisfies Record<string, Vec3>;

export type ViewName = keyof typeof VIEWS;

const VIEW_NOTES: Readonly<Record<ViewName, string>> = {
  iso: "from the south-east, looking north-west and down",
  "iso-se": "from the south-east, looking north-west and down",
  "iso-sw": "from the south-west, looking north-east and down",
  "iso-ne": "from the north-east, looking south-west and down",
  "iso-nw": "from the north-west, looking south-east and down",
  north: "the north side (east is on the left)",
  south: "the south side (east is on the right)",
  east: "the east side (north is on the right)",
  west: "the west side (north is on the left)",
  top: "from above, north is up",
};

export function describeView(view: ViewName): string {
  return VIEW_NOTES[view];
}

export function isViewName(name: string): name is ViewName {
  return Object.hasOwn(VIEWS, name);
}

const add = (a: Vec3, b: Vec3, t = 1): Vec3 => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t];
const scale = (a: Vec3, t: number): Vec3 => [a[0] * t, a[1] * t, a[2] * t];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export function normalize(a: Vec3): Vec3 {
  return scale(a, 1 / Math.hypot(...a));
}

const ZERO: Vec3 = [0, 0, 0];
/** Largest zoom of an automatic view, so that one block does not fill the image. */
const MAX_BLOCK_PIXELS = 96;
/** Share of the image an automatic view fills. */
const FILL = 0.92;

function basis(forward: Vec3): { right: Vec3; up: Vec3 } {
  // Straight down has no horizontal reference; the image's top is north then.
  const reference: Vec3 = Math.abs(forward[1]) > 0.999 ? [0, 0, -1] : [0, 1, 0];
  const right = normalize(cross(forward, reference));
  return { right, up: cross(right, forward) };
}

/** A parallel camera along a named view, framing the blocks in the given boxes. */
export function viewCamera(
  view: ViewName,
  parts: readonly Bounds[],
  width: number,
  height: number,
): Camera {
  const forward = normalize(VIEWS[view]);
  const { right, up } = basis(forward);
  // The build's extent along each camera axis: [low, high] pairs.
  const extent = [right, up, forward].map((along): [number, number] => {
    let low = Infinity;
    let high = -Infinity;
    for (const { min, max } of parts) {
      let near = 0;
      let far = 0;
      for (const a of [0, 1, 2] as const) {
        const p = min[a] * along[a];
        const q = (max[a] + 1) * along[a];
        near += Math.min(p, q);
        far += Math.max(p, q);
      }
      low = Math.min(low, near);
      high = Math.max(high, far);
    }
    return [low, high];
  }) as [[number, number], [number, number], [number, number]];
  const [across, upward, inward] = extent;
  const zoom = Math.min(
    MAX_BLOCK_PIXELS * (width / 1200),
    (width * FILL) / (across[1] - across[0]),
    (height * FILL) / (upward[1] - upward[0]),
  );
  // The image's center, one block in front of the nearest block.
  const back = add(
    add(scale(right, (across[0] + across[1]) / 2), up, (upward[0] + upward[1]) / 2),
    forward,
    inward[0] - 1,
  );
  const originX = scale(right, 1 / zoom);
  const originY = scale(up, -1 / zoom);
  const origin = add(add(back, originX, -width / 2), originY, -height / 2);
  return {
    origin,
    originX,
    originY,
    direction: forward,
    directionX: ZERO,
    directionY: ZERO,
    forward,
    right,
    up,
    blockPixels: () => zoom,
    project(p) {
      const offset = add(p, back, -1);
      return [
        width / 2 + dot(offset, right) * zoom,
        height / 2 - dot(offset, up) * zoom,
        dot(offset, forward),
      ];
    },
    perspective: false,
  };
}

/** A perspective camera at `eye`, looking at `target`, with a vertical field of view in degrees. */
export function eyeCamera(
  eye: Vec3,
  target: Vec3,
  fov: number,
  width: number,
  height: number,
): Camera {
  const toTarget = add(target, eye, -1);
  if (dot(toTarget, toTarget) === 0) throw new Error("--eye and --target are the same point");
  const forward = normalize(toTarget);
  const { right, up } = basis(forward);
  const focal = height / 2 / Math.tan((fov * Math.PI) / 360);
  const directionX = scale(right, 1 / focal);
  const directionY = scale(up, -1 / focal);
  return {
    origin: eye,
    originX: ZERO,
    originY: ZERO,
    direction: add(add(forward, directionX, -width / 2), directionY, -height / 2),
    directionX,
    directionY,
    forward,
    right,
    up,
    blockPixels: (t) => focal / t,
    project(p) {
      const offset = add(p, eye, -1);
      const t = dot(offset, forward);
      return [
        width / 2 + (dot(offset, right) * focal) / t,
        height / 2 - (dot(offset, up) * focal) / t,
        t,
      ];
    },
    perspective: true,
  };
}
