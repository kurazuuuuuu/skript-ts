import type { Expr } from "../../index.js";
import { noiseAt, seedOf, unitAt } from "./pattern.js";

/** A block with an optional state: `"stone bricks"`, `"oak_stairs[facing=north,half=top]"`. */
export type BlockSpec = string;

/** One 16x16x16 cube: a palette id when every block is the same, else 4096 ids in y, z, x order. */
export type Section = number | Uint16Array;

/** Cells of one section. */
export const SECTION_CELLS = 4096;

/** Sections are addressed by coordinates divided by 16. A key fits a double exactly (22 + 22 + 8 bits). */
export function sectionKey(sx: number, sy: number, sz: number): number {
  return ((sx + 0x200000) * 0x400000 + (sz + 0x200000)) * 256 + (sy + 128);
}

export function sectionCoords(key: number): [sx: number, sy: number, sz: number] {
  const column = Math.floor(key / 256);
  return [
    Math.floor(column / 0x400000) - 0x200000,
    (key % 256) - 128,
    (column % 0x400000) - 0x200000,
  ];
}

const HORIZONTAL_LIMIT = 30_000_000;
/** The lowest and highest y any Minecraft world can have. */
const LOWEST_Y = -2032;
const HIGHEST_Y = 2031;

/**
 * One spelling per block: lowercase, `_` for spaces, no `minecraft:`,
 * states sorted by name. States left out stay left out; the server
 * fills in their defaults.
 */
export function normalizeBlock(spec: BlockSpec): string {
  const m = /^\s*(?:minecraft:)?([a-z0-9_ ]+?)\s*(?:\[([^[\]]*)\])?\s*$/i.exec(spec);
  if (m === null) {
    throw new RangeError(
      `invalid block "${spec}" (write it like "stone_bricks" or "oak_stairs[facing=north]")`,
    );
  }
  const name = (m[1] as string).replace(/\s+/g, "_").toLowerCase();
  if (m[2] === undefined || m[2].trim() === "") return name;
  const states = m[2].split(",").map((part) => {
    const state = /^\s*([a-z0-9_]+)\s*=\s*([a-z0-9_]+)\s*$/i.exec(part);
    if (state === null) throw new RangeError(`invalid block state in "${spec}"`);
    return `${state[1]}=${state[2]}`.toLowerCase();
  });
  return `${name}[${states.sort().join(",")}]`;
}

/**
 * Leaves decay on their own unless they are persistent, as the ones a
 * player places are. The finished world would not stay finished, so
 * leaves are persistent unless the text says otherwise.
 */
function keepLeaves(block: string): string {
  if (!/_leaves(\[|$)/.test(block) || /[[,]persistent=/.test(block)) return block;
  return normalizeBlock(
    block.includes("[") ? block.replace("]", ",persistent=true]") : `${block}[persistent=true]`,
  );
}

const typeName = (block: string): string => block.split("[", 1)[0] as string;

type Picker = (x: number, y: number, z: number) => number;

export interface CanvasOptions {
  /** Lowest and highest drawable y, whole numbers. Default `[-64, 319]`, the overworld. */
  height?: readonly [min: number, max: number];
  /** What a cell nobody drew is taken to hold. Default air. */
  base?: Expr | BlockSpec | ((x: number, y: number, z: number) => Expr | BlockSpec);
}

/**
 * The finished world in memory. A cell is either *drawn* (it has a
 * block, air included) or *undrawn* (null): undrawn cells are not
 * managed and never written to the server.
 */
export class WorldCanvas {
  private readonly sections = new Map<number, Section>();
  // Id 0 is "undrawn", so a fresh section needs no initialization.
  private readonly names: string[] = [""];
  private readonly ids = new Map<string, number>();
  private lastKey = -1;
  private last: Section = 0;
  private readonly minY: number;
  private readonly maxY: number;
  private readonly base: (x: number, y: number, z: number) => number;

  constructor(options: CanvasOptions = {}) {
    const [min, max] = options.height ?? [-64, 319];
    if (
      !(Number.isInteger(min) && Number.isInteger(max)) ||
      !(LOWEST_Y <= min && min <= max && max <= HIGHEST_Y)
    ) {
      throw new RangeError(
        `invalid height [${min}, ${max}]: give the lowest and the highest y as whole numbers from ${LOWEST_Y} to ${HIGHEST_Y}`,
      );
    }
    this.minY = min;
    this.maxY = max;
    const base = options.base ?? "air";
    if (typeof base === "function") {
      this.base = (x, y, z) => this.idOf(blockText(base(x, y, z)));
    } else {
      const id = this.idOf(blockText(base));
      this.base = () => id;
    }
  }

  /** The block at a position, or null when it is undrawn. */
  get(x: number, y: number, z: number): string | null {
    const id = this.idAt(Math.floor(x), Math.floor(y), Math.floor(z));
    return id === 0 ? null : (this.names[id] as string);
  }

  /** Draw one block; null makes the position undrawn again. */
  set(x: number, y: number, z: number, block: Expr | BlockSpec | null): void {
    this.put(
      Math.floor(x),
      Math.floor(y),
      Math.floor(z),
      block === null ? 0 : this.idOf(blockText(block)),
    );
  }

  /**
   * Draw a shape with a fill: the same shape and fill builders as the
   * paint() statement (`cuboid`, `sphere`, `cylinder`, `blockLine`;
   * `uniformFill`, `mixFill`, `noiseFill`), with fixed positions and
   * numbers. A block alone is a uniform fill. With `replace`,
   * only cells holding that block are drawn: a bare name matches any
   * state (paint() compares nothing else), a name with states only the
   * same states as drawn, and an undrawn cell counts as its base block.
   * Unlike paint(), which leaves a block of the same material alone, a
   * drawn cell always takes the fill's states.
   */
  paint(shape: Expr, fill: Expr | BlockSpec, options: { replace?: Expr | BlockSpec } = {}): void {
    const uniform = this.uniformId(fill);
    const pick = uniform === null ? this.picker(fill as Expr) : () => uniform;
    const matches = options.replace === undefined ? null : this.matcher(blockText(options.replace));
    const write = (x: number, y: number, z: number): void => {
      if (matches !== null && !matches(this.idAt(x, y, z) || this.base(x, y, z))) return;
      this.put(x, y, z, pick(x, y, z));
    };
    switch (shape.kind) {
      case "cuboidShape": {
        const a = position(shape.from);
        const b = position(shape.to);
        const lo = a.map((v, i) => Math.min(v, b[i] as number)) as Position;
        const hi = a.map((v, i) => Math.max(v, b[i] as number)) as Position;
        this.cuboid(lo, hi, matches === null ? uniform : null, write);
        break;
      }
      case "sphereShape": {
        const [cx, cy, cz] = position(shape.center);
        const r = number(shape.radius);
        const n = Math.ceil(r);
        for (let dy = -n; dy <= n; dy++) {
          for (let dz = -n; dz <= n; dz++) {
            for (let dx = -n; dx <= n; dx++) {
              if (r >= 0 && dx * dx + dy * dy + dz * dz <= r * r) write(cx + dx, cy + dy, cz + dz);
            }
          }
        }
        break;
      }
      case "cylinderShape": {
        const [cx, cy, cz] = position(shape.center);
        const r = number(shape.radius);
        const height = number(shape.height);
        if (r < 0 || height <= 0) break;
        const levels = Math.max(1, Math.round(height));
        const n = Math.ceil(r);
        for (let dy = 0; dy < levels; dy++) {
          for (let dz = -n; dz <= n; dz++) {
            for (let dx = -n; dx <= n; dx++) {
              if (dx * dx + dz * dz <= r * r) write(cx + dx, cy + dy, cz + dz);
            }
          }
        }
        break;
      }
      case "lineShape": {
        const [ax, ay, az] = position(shape.from);
        const [bx, by, bz] = position(shape.to);
        const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay), Math.abs(bz - az));
        const step = (from: number, to: number, i: number): number =>
          steps === 0 ? from : from + Math.round(((to - from) * i) / steps);
        for (let i = 0; i <= steps; i++) write(step(ax, bx, i), step(ay, by, i), step(az, bz, i));
        break;
      }
      default:
        throw new TypeError(
          `paint takes a cuboid, sphere, cylinder or blockLine as its shape, got ${shape.kind}`,
        );
    }
  }

  /** Visit every drawn cell, section by section. */
  forEach(visit: (x: number, y: number, z: number, block: string) => void): void {
    for (const [key, section] of this.sections) {
      const [sx, sy, sz] = sectionCoords(key);
      for (let i = 0; i < SECTION_CELLS; i++) {
        const id = typeof section === "number" ? section : (section[i] as number);
        if (id === 0) continue;
        const name = this.names[id] as string;
        visit(sx * 16 + (i & 15), sy * 16 + (i >> 8), sz * 16 + ((i >> 4) & 15), name);
      }
    }
  }

  // --- used by the migration code -----------------------------------

  /** @internal Drawn sections by key. */
  get sectionMap(): ReadonlyMap<number, Section> {
    return this.sections;
  }

  /** @internal Block texts by id; id 0 is "undrawn". */
  get palette(): readonly string[] {
    return this.names;
  }

  /** @internal */
  setSection(key: number, section: Section): void {
    this.sections.set(key, section);
    this.lastKey = -1;
  }

  /** @internal The base block of a position. */
  baseAt(x: number, y: number, z: number): string {
    return this.names[this.base(x, y, z)] as string;
  }

  /** @internal The palette id of a block, added when new. */
  idOf(spec: BlockSpec): number {
    const known = this.ids.get(spec);
    if (known !== undefined) return known;
    const name = keepLeaves(normalizeBlock(spec));
    let id = this.ids.get(name);
    if (id === undefined) {
      id = this.names.length;
      if (id > 0xffff) throw new RangeError("too many different blocks (the limit is 65,535)");
      this.names.push(name);
      this.ids.set(name, id);
    }
    this.ids.set(spec, id);
    return id;
  }

  // ------------------------------------------------------------------

  private section(key: number): Section {
    if (key !== this.lastKey) {
      this.last = this.sections.get(key) ?? 0;
      this.lastKey = key;
    }
    return this.last;
  }

  private idAt(x: number, y: number, z: number): number {
    if (y < this.minY || y > this.maxY) return 0;
    const section = this.section(sectionKey(x >> 4, y >> 4, z >> 4));
    if (typeof section === "number") return section;
    return section[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)] as number;
  }

  private checkPosition(x: number, y: number, z: number): void {
    if (
      !(y >= this.minY && y <= this.maxY) ||
      !(Math.abs(x) <= HORIZONTAL_LIMIT && Math.abs(z) <= HORIZONTAL_LIMIT)
    ) {
      throw new RangeError(
        `(${x}, ${y}, ${z}) is outside the world (y goes from ${this.minY} to ${this.maxY})`,
      );
    }
  }

  private put(x: number, y: number, z: number, id: number): void {
    this.checkPosition(x, y, z);
    const key = sectionKey(x >> 4, y >> 4, z >> 4);
    let section = this.section(key);
    if (typeof section === "number") {
      if (section === id) return;
      section = new Uint16Array(SECTION_CELLS).fill(section);
      this.sections.set(key, section);
      this.last = section;
    }
    section[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)] = id;
  }

  private cuboid(
    [x0, y0, z0]: Position,
    [x1, y1, z1]: Position,
    uniform: number | null,
    write: (x: number, y: number, z: number) => void,
  ): void {
    this.checkPosition(x0, y0, z0);
    this.checkPosition(x1, y1, z1);
    for (let sx = x0 >> 4; sx <= x1 >> 4; sx++) {
      for (let sz = z0 >> 4; sz <= z1 >> 4; sz++) {
        for (let sy = y0 >> 4; sy <= y1 >> 4; sy++) {
          const [ax, bx] = [Math.max(x0, sx * 16), Math.min(x1, sx * 16 + 15)];
          const [ay, by] = [Math.max(y0, sy * 16), Math.min(y1, sy * 16 + 15)];
          const [az, bz] = [Math.max(z0, sz * 16), Math.min(z1, sz * 16 + 15)];
          // A whole cube of one block costs one map entry.
          if (uniform !== null && bx - ax === 15 && by - ay === 15 && bz - az === 15) {
            this.setSection(sectionKey(sx, sy, sz), uniform);
            continue;
          }
          for (let y = ay; y <= by; y++) {
            for (let z = az; z <= bz; z++) {
              for (let x = ax; x <= bx; x++) write(x, y, z);
            }
          }
        }
      }
    }
  }

  private uniformId(fill: Expr | BlockSpec): number | null {
    if (typeof fill === "string") return this.idOf(fill);
    if (fill.kind === "uniformFill") return this.idOf(blockText(fill.item));
    return fill.kind === "item" ? this.idOf(fill.name) : null;
  }

  private picker(fill: Expr): Picker {
    if (fill.kind === "mixFill") {
      const parts = fill.entries.map((e) => ({
        id: this.idOf(blockText(e.item)),
        weight: e.weight,
      }));
      const total = parts.reduce((sum, p) => sum + p.weight, 0);
      const fallback = (parts[parts.length - 1] as { id: number }).id;
      const seed = seedOf(fill.seed);
      return (x, y, z) => {
        let u = unitAt(seed, x, y, z) * total;
        for (const p of parts) {
          u -= p.weight;
          if (u < 0) return p.id;
        }
        return fallback;
      };
    }
    if (fill.kind === "noiseFill") {
      const base = this.idOf(blockText(fill.base));
      const spot = this.idOf(blockText(fill.spot));
      const { scale } = fill;
      const threshold = 1 - fill.amount;
      const seed = seedOf(fill.seed);
      return (x, y, z) => (noiseAt(seed, x, y, z, scale) >= threshold ? spot : base);
    }
    throw new TypeError(
      `paint takes a uniformFill, mixFill, noiseFill or a block name as its fill, got ${fill.kind}`,
    );
  }

  private matcher(spec: BlockSpec): (id: number) => boolean {
    const wanted = normalizeBlock(spec);
    // In the palette, so that `world make` checks this name as well.
    const exact = this.idOf(wanted);
    if (wanted.includes("[")) return (id) => id === exact;
    const known: boolean[] = [];
    return (id) => (known[id] ??= typeName(this.names[id] as string) === wanted);
  }
}

type Position = [x: number, y: number, z: number];

/** The value of a number that is fixed at build time. */
function number(e: Expr | number): number {
  const v = typeof e === "number" ? e : e.kind === "number" ? e.value : NaN;
  if (!Number.isFinite(v)) {
    throw new TypeError("positions and sizes on a canvas must be fixed numbers");
  }
  return v;
}

function position(e: Expr): Position {
  if (e.kind !== "locationAt" || e.world !== undefined) {
    throw new TypeError(
      "positions on a canvas must be location(x, y, z), without a world (defineWorld names it)",
    );
  }
  return [Math.floor(number(e.x)), Math.floor(number(e.y)), Math.floor(number(e.z))];
}

function blockText(e: Expr | BlockSpec): BlockSpec {
  if (typeof e === "string") return e;
  if (e.kind === "item") return e.name;
  if (e.kind === "string") return e.value;
  throw new TypeError(`blocks on a canvas must be item("...") or a text, got ${e.kind}`);
}
