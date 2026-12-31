/**
 * A small software renderer for voxel maps. Visible faces are drawn
 * into a depth buffer first; only the pixels that survive are then
 * lit, so the cost of shadows depends on the image size and not on
 * the size of the build.
 */
import { type Camera, type Vec3, dot, normalize } from "./camera.js";
import type { Look } from "./looks.js";
import type { Box } from "./shapes.js";
import type { Texture } from "./textures.js";
import type { Bounds, Section, VoxelMap } from "./voxels.js";

/**
 * A colored point drawn over the blocks, hidden by blocks in front
 * of it. This is where effects plug in: something that moves over
 * time (particles, say) renders one image per moment, each with that
 * moment's points.
 */
export interface PreviewPoint {
  x: number;
  y: number;
  z: number;
  /** 0xRRGGBB */
  color: number;
  /** Diameter in blocks; default 0.2. */
  size?: number;
}

export interface Scene {
  map: VoxelMap;
  /** One look per palette id; see looksOf(). */
  looks: readonly Look[];
  /** Only blocks inside this box are drawn, as if the rest were not there. */
  bounds: Bounds;
  points?: readonly PreviewPoint[];
}

export interface Image {
  width: number;
  height: number;
  rgba: Uint8Array;
}

/** Samples per pixel along each axis. */
const SUPERSAMPLE = 2;

/** Anything nearer to the eye than this (in blocks) is not drawn. */
const NEAR = 1e-3;

/** Corner pairs along a face's outline; bit 0 is u, bit 1 is v. */
const EDGES = [
  [0, 1],
  [1, 3],
  [3, 2],
  [2, 0],
] as const;

/** Face directions 0..5: -x +x -y +y -z +z. `d >> 1` is the axis, `d & 1` the sign. */
const FACES = 6;

/** The faces to draw, as parallel growable arrays. */
class FaceList {
  length = 0;
  x = new Int32Array(1024);
  y = new Int32Array(1024);
  z = new Int32Array(1024);
  /** look id | box index << 16 | direction << 24 */
  info = new Uint32Array(1024);

  add(x: number, y: number, z: number, look: number, box: number, face: number): void {
    const i = this.length++;
    if (i === this.x.length) {
      const grow = <T extends Int32Array | Uint32Array>(from: T, to: T): T => (to.set(from), to);
      this.x = grow(this.x, new Int32Array(i * 2));
      this.y = grow(this.y, new Int32Array(i * 2));
      this.z = grow(this.z, new Int32Array(i * 2));
      this.info = grow(this.info, new Uint32Array(i * 2));
    }
    this.x[i] = x;
    this.y[i] = y;
    this.z[i] = z;
    this.info[i] = (look | (box << 16) | (face << 24)) >>> 0;
  }
}

/** Looks and block ids behind one bounded, slice-aware lookup. */
class Grid {
  /** Was the last lookup in a section nothing was ever written to? */
  inEmptySection = false;
  private section: Section | undefined;
  private cx = NaN;
  private cy = NaN;
  private cz = NaN;

  constructor(
    readonly map: VoxelMap,
    readonly min: Vec3,
    readonly max: Vec3,
  ) {}

  id(x: number, y: number, z: number): number {
    const { min, max } = this;
    this.inEmptySection = false;
    if (x < min[0] || y < min[1] || z < min[2] || x > max[0] || y > max[1] || z > max[2]) return 0;
    const cx = x >> 4;
    const cy = y >> 4;
    const cz = z >> 4;
    if (cx !== this.cx || cy !== this.cy || cz !== this.cz) {
      this.section = this.map.section(cx, cy, cz);
      this.cx = cx;
      this.cy = cy;
      this.cz = cz;
    }
    if (this.section === undefined) {
      this.inEmptySection = true;
      return 0;
    }
    return this.section.data[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)] as number;
  }
}

export function render(scene: Scene, camera: Camera, width: number, height: number): Image {
  return new Renderer(scene, camera, width, height).draw();
}

/** Build a camera for the supersampled image; `make` gets the size to frame. */
export function renderView(
  scene: Scene,
  make: (width: number, height: number) => Camera,
  width: number,
  height: number,
): Image {
  const camera = make(width * SUPERSAMPLE, height * SUPERSAMPLE);
  return render(scene, camera, width, height);
}

class Renderer {
  private readonly grid: Grid;
  private readonly w: number;
  private readonly h: number;
  private readonly depth: Float64Array;
  private readonly faceAt: Int32Array;
  private readonly color: Float32Array;
  private readonly opaque = new FaceList();
  private readonly clear = new FaceList();
  private readonly cell = [0, 0, 0];
  private readonly beside = [0, 0, 0];
  private readonly rgb = [0, 0, 0];
  private readonly cornerDepth = [0, 0, 0, 0];
  /** Toward the sun: over the camera's shoulder, so visible sides differ in brightness. */
  private readonly sun: Vec3;

  constructor(
    private readonly scene: Scene,
    private readonly camera: Camera,
    private readonly width: number,
    private readonly height: number,
  ) {
    const { min, max } = scene.bounds;
    this.grid = new Grid(scene.map, min, max);
    this.w = width * SUPERSAMPLE;
    this.h = height * SUPERSAMPLE;
    this.depth = new Float64Array(this.w * this.h).fill(Infinity);
    this.faceAt = new Int32Array(this.w * this.h).fill(-1);
    this.color = new Float32Array(this.w * this.h * 3);
    const level: Vec3 =
      Math.abs(camera.forward[1]) > 0.999
        ? camera.up
        : normalize([camera.forward[0], 0, camera.forward[2]]);
    const { right } = camera;
    this.sun = normalize([
      -0.55 * level[0] - 0.42 * right[0],
      1,
      -0.55 * level[2] - 0.42 * right[2],
    ]);
  }

  draw(): Image {
    this.collectFaces();
    for (let i = 0; i < this.opaque.length; i++) this.rasterize(this.opaque, i, 0);
    this.background();
    this.light();
    this.blendClearFaces();
    for (const point of this.scene.points ?? []) this.drawPoint(point);
    return this.downsample();
  }

  // -----------------------------------------------------------------
  // Faces
  // -----------------------------------------------------------------

  private collectFaces(): void {
    const { looks, map } = this.scene;
    const { grid, camera } = this;
    const { min, max } = grid;
    // A parallel camera sees the same three directions everywhere.
    const facing: boolean[] = [];
    for (let face = 0; face < FACES; face++) {
      const along = camera.forward[(face >> 1) as 0 | 1 | 2] * (face & 1 ? 1 : -1);
      facing.push(camera.perspective || along < -1e-9);
    }
    for (const { cx, cy, cz, data } of map.sections()) {
      const x0 = Math.max(min[0], cx * 16);
      const y0 = Math.max(min[1], cy * 16);
      const z0 = Math.max(min[2], cz * 16);
      const x1 = Math.min(max[0], cx * 16 + 15);
      const y1 = Math.min(max[1], cy * 16 + 15);
      const z1 = Math.min(max[2], cz * 16 + 15);
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          const row = ((y & 15) << 8) | ((z & 15) << 4);
          for (let x = x0; x <= x1; x++) {
            const id = data[row | (x & 15)] as number;
            if (id < 2) continue;
            const look = looks[id] as Look;
            const faces = look.alpha < 1 ? this.clear : this.opaque;
            for (let b = 0; b < look.boxes.length; b++) {
              const box = look.boxes[b] as Box;
              for (let face = 0; face < FACES; face++) {
                if (facing[face] !== true) continue;
                const axis = face >> 1;
                const positive = (face & 1) === 1;
                const plane = box[positive ? axis + 3 : axis] as number;
                if (camera.perspective) {
                  const at = (axis === 0 ? x : axis === 1 ? y : z) + plane / 16;
                  const eye = camera.origin[axis as 0 | 1 | 2];
                  if (positive ? eye <= at : eye >= at) continue;
                }
                if (plane === (positive ? 16 : 0)) {
                  const step = positive ? 1 : -1;
                  const other = grid.id(
                    axis === 0 ? x + step : x,
                    axis === 1 ? y + step : y,
                    axis === 2 ? z + step : z,
                  );
                  if (other >= 2) {
                    if ((looks[other] as Look).solid) continue;
                    if (other === id && look.alpha < 1) continue;
                  }
                }
                faces.add(x, y, z, id, b, face);
              }
            }
          }
        }
      }
    }
  }

  /**
   * Walk the pixels a face covers. Each pixel's ray is intersected
   * with the face's plane and tested against its rectangle, which
   * needs no clipping and leaves no cracks between neighbours.
   * Opaque faces enter the depth buffer; clear ones are blended over
   * the lit image with the given brightness.
   *
   * (This and everything it calls per pixel avoids inner functions:
   * under tsx each one created costs a helper call.)
   */
  private rasterize(faces: FaceList, index: number, brightness: number): void {
    const { camera, w, h, depth, faceAt } = this;
    const info = faces.info[index] as number;
    const look = this.scene.looks[info & 0xffff] as Look;
    const box = look.boxes[(info >>> 16) & 0xff] as Box;
    const face = info >>> 24;
    const axis = face >> 1;
    const ua = (axis + 1) % 3;
    const va = (axis + 2) % 3;
    const block: Vec3 = [
      faces.x[index] as number,
      faces.y[index] as number,
      faces.z[index] as number,
    ];
    const a = axis as 0 | 1 | 2;
    const ub = ua as 0 | 1 | 2;
    const vb = va as 0 | 1 | 2;
    const plane = block[a] + (box[face & 1 ? axis + 3 : axis] as number) / 16;
    const u0 = block[ub] + (box[ua] as number) / 16;
    const u1 = block[ub] + (box[ua + 3] as number) / 16;
    const v0 = block[vb] + (box[va] as number) / 16;
    const v1 = block[vb] + (box[va + 3] as number) / 16;

    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const corner = [0, 0, 0];
    corner[axis] = plane;
    const { cornerDepth } = this;
    let behind = 0;
    for (let i = 0; i < 4; i++) {
      corner[ua] = i & 1 ? u1 : u0;
      corner[va] = i & 2 ? v1 : v0;
      const [px, py, t] = camera.project(corner as unknown as Vec3);
      cornerDepth[i] = t;
      if (t <= NEAR) {
        behind++;
        continue;
      }
      x0 = Math.min(x0, px);
      x1 = Math.max(x1, px);
      y0 = Math.min(y0, py);
      y1 = Math.max(y1, py);
    }
    if (behind === 4) return;
    if (behind > 0) {
      // Partly behind the eye: the outline ends where its edges pass it.
      for (const [i, j] of EDGES) {
        const from = cornerDepth[i] as number;
        const to = cornerDepth[j] as number;
        if (from <= NEAR === to <= NEAR) continue;
        const part = (NEAR - from) / (to - from);
        const iu = i & 1;
        const iv = i >> 1;
        corner[ua] = u0 + (u1 - u0) * (iu + part * ((j & 1) - iu));
        corner[va] = v0 + (v1 - v0) * (iv + part * ((j >> 1) - iv));
        const [px, py] = camera.project(corner as unknown as Vec3);
        x0 = Math.min(x0, px);
        x1 = Math.max(x1, px);
        y0 = Math.min(y0, py);
        y1 = Math.max(y1, py);
      }
    }
    const left = Math.max(0, Math.ceil(x0 - 0.5));
    const right = Math.min(w - 1, Math.floor(x1 - 0.5));
    const top = Math.max(0, Math.ceil(y0 - 0.5));
    const bottom = Math.min(h - 1, Math.floor(y1 - 0.5));
    if (left > right || top > bottom) return;

    const { origin, originX, originY, direction, directionX, directionY } = camera;
    const cut = look.textures?.cutout === true ? faceTexture(look, face) : null;
    const clear = look.alpha < 1;
    const slack = 1e-7;
    for (let j = top; j <= bottom; j++) {
      const py = j + 0.5;
      const oa = origin[a] + py * originY[a];
      const ou = origin[ub] + py * originY[ub];
      const ov = origin[vb] + py * originY[vb];
      const da = direction[a] + py * directionY[a];
      const du = direction[ub] + py * directionY[ub];
      const dv = direction[vb] + py * directionY[vb];
      for (let i = left; i <= right; i++) {
        const px = i + 0.5;
        const t = (plane - oa - px * originX[a]) / (da + px * directionX[a]);
        const pixel = j * w + i;
        if (!(t > NEAR) || t >= (depth[pixel] as number)) continue;
        const u = ou + px * originX[ub] + t * (du + px * directionX[ub]);
        if (u < u0 - slack || u > u1 + slack) continue;
        const v = ov + px * originX[vb] + t * (dv + px * directionX[vb]);
        if (v < v0 - slack || v > v1 + slack) continue;
        if (cut !== null && texel(cut, axis, u - block[ub], v - block[vb], 3) < 26) continue;
        if (clear) {
          this.blend(pixel, look, face, block, u - block[ub], v - block[vb], t, brightness);
          continue;
        }
        depth[pixel] = t;
        faceAt[pixel] = index;
      }
    }
  }

  // -----------------------------------------------------------------
  // Light
  // -----------------------------------------------------------------

  private background(): void {
    const { color, w, h } = this;
    for (let j = 0; j < h; j++) {
      const t = j / h;
      for (let i = 0; i < w; i++) {
        const at = (j * w + i) * 3;
        color[at] = 0.6 + 0.24 * t;
        color[at + 1] = 0.71 + 0.17 * t;
        color[at + 2] = 0.82 + 0.1 * t;
      }
    }
  }

  private light(): void {
    const { camera, color, depth, faceAt, opaque, sun, w, h } = this;
    const { looks } = this.scene;
    const { origin, originX, originY, direction, directionX, directionY } = camera;
    const p = [0, 0, 0];
    const corners = new Float64Array(4);
    const { rgb } = this;
    let cornersOf = -1;
    for (let pixel = 0; pixel < w * h; pixel++) {
      const index = faceAt[pixel] as number;
      if (index < 0) continue;
      const px = (pixel % w) + 0.5;
      const py = Math.floor(pixel / w) + 0.5;
      const t = depth[pixel] as number;
      for (let a = 0 as 0 | 1 | 2; a < 3; a++) {
        p[a] =
          origin[a] +
          px * originX[a] +
          py * originY[a] +
          t * (direction[a] + px * directionX[a] + py * directionY[a]);
      }
      const info = opaque.info[index] as number;
      const look = looks[info & 0xffff] as Look;
      const face = info >>> 24;
      const axis = face >> 1;
      const sign = face & 1 ? 1 : -1;
      // Snap onto the plane, then look from just outside the face.
      const box = look.boxes[(info >>> 16) & 0xff] as Box;
      const block = [
        opaque.x[index] as number,
        opaque.y[index] as number,
        opaque.z[index] as number,
      ];
      p[axis] = (block[axis] as number) + (box[face & 1 ? axis + 3 : axis] as number) / 16;
      const ua = (axis + 1) % 3;
      const va = (axis + 2) % 3;
      const u = (p[ua] as number) - (block[ua] as number);
      const v = (p[va] as number) - (block[va] as number);
      this.baseColor(look, face, block, u, v, camera.blockPixels(t) / SUPERSAMPLE, rgb);

      let brightness = 1;
      if (!look.glows) {
        if (cornersOf !== index) {
          this.occlusion(block, p[axis] as number, axis, sign, corners);
          cornersOf = index;
        }
        const cu = Math.max(0, Math.min(1, u));
        const cv = Math.max(0, Math.min(1, v));
        const near = (corners[0] as number) * (1 - cu) + (corners[1] as number) * cu;
        const far = (corners[2] as number) * (1 - cu) + (corners[3] as number) * cu;
        const open = near * (1 - cv) + far * cv;
        const slope = (sun[axis as 0 | 1 | 2] as number) * sign;
        const lit = slope > 0 ? slope * this.sunlight(p, axis, sign) : 0;
        const sky = face === 3 ? 0.68 : face === 2 ? 0.48 : axis === 0 ? 0.62 : 0.66;
        brightness = sky * open + 0.5 * lit;
      }
      const at = pixel * 3;
      color[at] = (rgb[0] as number) * brightness;
      color[at + 1] = (rgb[1] as number) * brightness;
      color[at + 2] = (rgb[2] as number) * brightness;
    }
  }

  /** A face's own color at (u, v) within its block, 0..1 per channel. */
  private baseColor(
    look: Look,
    face: number,
    block: readonly number[],
    u: number,
    v: number,
    blockPixels: number,
    out: number[],
  ): void {
    const texture = faceTexture(look, face);
    if (texture !== null) {
      const axis = face >> 1;
      const { tint, tintTopOnly } = look.textures as NonNullable<Look["textures"]>;
      const tinted = tint !== null && (!tintTopOnly || face === 3);
      for (let c = 0; c < 3; c++) {
        out[c] = (texel(texture, axis, u, v, c) / 255) * (tinted ? (tint[c] as number) : 1);
      }
      return;
    }
    const { side, top, bottom } = look.color;
    const rgb = face === 3 ? top : face === 2 ? bottom : side;
    // Plain colors hide the block grid; a slight variation and a thin outline bring it back.
    const [x = 0, y = 0, z = 0] = block;
    let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x5f356495);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    let shade = 0.97 + (((h ^ (h >>> 13)) & 255) / 255) * 0.06;
    if (blockPixels >= 8 && Math.min(u, v, 1 - u, 1 - v) < 0.6 / blockPixels) shade *= 0.86;
    out[0] = (((rgb >> 16) & 255) / 255) * shade;
    out[1] = (((rgb >> 8) & 255) / 255) * shade;
    out[2] = ((rgb & 255) / 255) * shade;
  }

  /** How open each corner of a face is, 0..1, judged by the blocks around it. */
  private occlusion(
    block: readonly number[],
    plane: number,
    axis: number,
    sign: number,
    out: Float64Array,
  ): void {
    const ua = (axis + 1) % 3;
    const va = (axis + 2) % 3;
    const { cell } = this;
    for (let a = 0; a < 3; a++) cell[a] = block[a] as number;
    cell[axis] = Math.floor(plane + sign * 0.01);
    const left = this.solidBeside(ua, va, -1, 0);
    const right = this.solidBeside(ua, va, 1, 0);
    const low = this.solidBeside(ua, va, 0, -1);
    const high = this.solidBeside(ua, va, 0, 1);
    for (let i = 0; i < 4; i++) {
      const across = i & 1 ? right : left;
      const along = i & 2 ? high : low;
      // Two walls meeting close the corner whatever stands behind them.
      const corner =
        across + along === 2 ? 1 : this.solidBeside(ua, va, i & 1 ? 1 : -1, i & 2 ? 1 : -1);
      out[i] = 1 - 0.16 * (across + along + corner);
    }
  }

  private solidBeside(ua: number, va: number, du: number, dv: number): 0 | 1 {
    const { beside, cell, grid } = this;
    for (let a = 0; a < 3; a++) beside[a] = cell[a] as number;
    beside[ua] = (beside[ua] as number) + du;
    beside[va] = (beside[va] as number) + dv;
    const id = grid.id(beside[0] as number, beside[1] as number, beside[2] as number);
    return id >= 2 && (this.scene.looks[id] as Look).solid ? 1 : 0;
  }

  /** The share of sunlight reaching a point: march toward the sun through the grid. */
  private sunlight(p: readonly number[], axis: number, sign: number): number {
    const { grid, sun } = this;
    const { looks } = this.scene;
    const start = [p[0] as number, p[1] as number, p[2] as number];
    start[axis] = (start[axis] as number) + sign * 1e-3;
    const [ox, oy, oz] = start as [number, number, number];
    const [dx, dy, dz] = sun;
    const { min, max } = grid;
    const sx = dx > 0 ? 1 : -1;
    const sz = dz > 0 ? 1 : -1;
    const ix = dx === 0 ? Infinity : Math.abs(1 / dx);
    const iy = 1 / dy; // the sun is always above
    const iz = dz === 0 ? Infinity : Math.abs(1 / dz);
    let x = Math.floor(ox);
    let y = Math.floor(oy);
    let z = Math.floor(oz);
    let tx = dx === 0 ? Infinity : ((dx > 0 ? x + 1 : x) - ox) / dx;
    let ty = (y + 1 - oy) / dy;
    let tz = dz === 0 ? Infinity : ((dz > 0 ? z + 1 : z) - oz) / dz;
    let light = 1;
    while (true) {
      if (y > max[1]) return light;
      if (sx > 0 ? x > max[0] : x < min[0]) return light;
      if (sz > 0 ? z > max[2] : z < min[2]) return light;
      const id = grid.id(x, y, z);
      if (id >= 2) {
        const look = looks[id] as Look;
        if (look.solid) return 0;
        for (const box of look.boxes) {
          if (!hits(box, ox - x, oy - y, oz - z, dx, dy, dz)) continue;
          if (look.alpha === 1) return look.textures?.cutout === true ? light * 0.45 : 0;
          light *= 0.8;
          break;
        }
      } else if (grid.inEmptySection) {
        // Nothing here at all: jump to the wall of this 16-block section.
        const t =
          Math.min(sectionWall(ox, dx, x), sectionWall(oy, dy, y), sectionWall(oz, dz, z)) + 1e-6;
        x = Math.floor(ox + dx * t);
        y = Math.floor(oy + dy * t);
        z = Math.floor(oz + dz * t);
        tx = dx === 0 ? Infinity : ((dx > 0 ? x + 1 : x) - ox) / dx;
        ty = (y + 1 - oy) / dy;
        tz = dz === 0 ? Infinity : ((dz > 0 ? z + 1 : z) - oz) / dz;
        continue;
      }
      if (tx < ty && tx < tz) {
        x += sx;
        tx += ix;
      } else if (ty < tz) {
        y += 1;
        ty += iy;
      } else {
        z += sz;
        tz += iz;
      }
    }
  }

  // -----------------------------------------------------------------
  // See-through faces and points
  // -----------------------------------------------------------------

  private blendClearFaces(): void {
    const { camera, clear, sun } = this;
    if (clear.length === 0) return;
    const far = new Float64Array(clear.length);
    for (let i = 0; i < clear.length; i++) {
      const info = clear.info[i] as number;
      const axis = (info >>> 24) >> 1;
      const center: [number, number, number] = [
        (clear.x[i] as number) + 0.5,
        (clear.y[i] as number) + 0.5,
        (clear.z[i] as number) + 0.5,
      ];
      center[axis] = (center[axis] as number) + ((info >>> 24) & 1 ? 0.5 : -0.5);
      const offset = center.map((c, a) => c - (camera.origin[a] as number)) as unknown as Vec3;
      far[i] = camera.perspective ? dot(offset, offset) : dot(offset, camera.forward);
    }
    const order = Uint32Array.from(far, (_, i) => i).sort(
      (a, b) => (far[b] as number) - (far[a] as number) || a - b,
    );
    for (const i of order) {
      const info = clear.info[i] as number;
      const look = this.scene.looks[info & 0xffff] as Look;
      const face = info >>> 24;
      const slope = Math.max(0, sun[(face >> 1) as 0 | 1 | 2] * (face & 1 ? 1 : -1));
      this.rasterize(clear, i, look.glows ? 1 : (face === 3 ? 0.7 : 0.62) + 0.42 * slope);
    }
  }

  /** Lay one see-through sample over the lit image. */
  private blend(
    pixel: number,
    look: Look,
    face: number,
    block: readonly number[],
    u: number,
    v: number,
    t: number,
    brightness: number,
  ): void {
    const { color, rgb } = this;
    this.baseColor(look, face, block, u, v, this.camera.blockPixels(t) / SUPERSAMPLE, rgb);
    for (let c = 0; c < 3; c++) {
      const at = pixel * 3 + c;
      color[at] =
        (color[at] as number) * (1 - look.alpha) +
        Math.min(1, (rgb[c] as number) * brightness) * look.alpha;
    }
  }

  private drawPoint({ x, y, z, color: rgb, size = 0.2 }: PreviewPoint): void {
    const { camera, color, depth, w, h } = this;
    const [px, py, t] = camera.project([x, y, z]);
    if (t <= NEAR) return;
    const radius = Math.max(SUPERSAMPLE / 2, (size * camera.blockPixels(t)) / 2);
    for (let j = Math.max(0, Math.floor(py - radius)); j <= Math.min(h - 1, py + radius); j++) {
      for (let i = Math.max(0, Math.floor(px - radius)); i <= Math.min(w - 1, px + radius); i++) {
        const pixel = j * w + i;
        if ((i + 0.5 - px) ** 2 + (j + 0.5 - py) ** 2 > radius * radius) continue;
        if (t > (depth[pixel] as number)) continue;
        color[pixel * 3] = ((rgb >> 16) & 255) / 255;
        color[pixel * 3 + 1] = ((rgb >> 8) & 255) / 255;
        color[pixel * 3 + 2] = (rgb & 255) / 255;
      }
    }
  }

  private downsample(): Image {
    const { color, width, height, w } = this;
    const rgba = new Uint8Array(width * height * 4);
    const samples = SUPERSAMPLE * SUPERSAMPLE;
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        const out = (j * width + i) * 4;
        for (let c = 0; c < 3; c++) {
          let sum = 0;
          for (let b = 0; b < SUPERSAMPLE; b++) {
            for (let a = 0; a < SUPERSAMPLE; a++) {
              const at = ((j * SUPERSAMPLE + b) * w + i * SUPERSAMPLE + a) * 3 + c;
              sum += Math.min(1, color[at] as number);
            }
          }
          rgba[out + c] = Math.round((sum / samples) * 255);
        }
        rgba[out + 3] = 255;
      }
    }
    return { width, height, rgba };
  }
}

/** Distance along a ray to the far side of the 16-block section holding coordinate `c`. */
function sectionWall(o: number, d: number, c: number): number {
  if (d === 0) return Infinity;
  return ((d > 0 ? (c >> 4) * 16 + 16 : (c >> 4) * 16) - o) / d;
}

function faceTexture(look: Look, face: number): Texture | null {
  if (look.textures === null) return null;
  return face === 3 ? look.textures.top : face === 2 ? look.textures.bottom : look.textures.side;
}

/** One channel of a texture at in-block coordinates along the face's two axes. */
function texel(texture: Texture, axis: number, u: number, v: number, channel: number): number {
  // Face axes are (axis + 1, axis + 2): x faces run (y, z), y faces (z, x), z faces (x, y).
  const across = axis === 2 ? u : v;
  const down = axis === 1 ? u : 1 - (axis === 0 ? u : v);
  const { width, rgba } = texture;
  const i = Math.max(0, Math.min(width - 1, Math.floor(across * width)));
  const j = Math.max(0, Math.min(width - 1, Math.floor(down * width)));
  return rgba[(j * width + i) * 4 + channel] as number;
}

/** Does a ray from outside or inside a block cell hit one of its boxes (sixteenths)? */
function hits(
  box: Box,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
): boolean {
  let from = 1e-6;
  let to = Infinity;
  for (let a = 0; a < 3; a++) {
    const o = a === 0 ? ox : a === 1 ? oy : oz;
    const d = a === 0 ? dx : a === 1 ? dy : dz;
    const lo = (box[a] as number) / 16;
    const hi = (box[a + 3] as number) / 16;
    if (d === 0) {
      if (o < lo || o > hi) return false;
      continue;
    }
    const t0 = (lo - o) / d;
    const t1 = (hi - o) / d;
    from = Math.max(from, Math.min(t0, t1));
    to = Math.min(to, Math.max(t0, t1));
  }
  return from < to;
}
