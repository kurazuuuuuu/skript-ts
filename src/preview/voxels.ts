/**
 * The sparse voxel map a preview is evaluated into: 16×16×16
 * sections, allocated on first write, holding 16-bit ids into a
 * palette of block states.
 */

/** A block type plus the state properties the script spelled out. */
export interface BlockState {
  /** Block type without its namespace, e.g. "oak_stairs". */
  name: string;
  /** Explicit properties only; everything else is the block's default. */
  props: Readonly<Record<string, string>>;
}

export interface Bounds {
  min: [number, number, number];
  max: [number, number, number];
}

/** Id 0: the script never wrote this position. */
export const UNWRITTEN = 0;
/** Id 1: the script wrote air here. */
export const AIR_ID = 1;

const AIR_NAMES: ReadonlySet<string> = new Set(["air", "cave_air", "void_air"]);

/** The canonical text of a state: `name[a=1,b=2]`, properties sorted. */
export function stateKey(state: BlockState): string {
  const entries = Object.entries(state.props).sort(([a], [b]) => (a < b ? -1 : 1));
  if (entries.length === 0) return state.name;
  return `${state.name}[${entries.map(([k, v]) => `${k}=${v}`).join(",")}]`;
}

/** Interned block states. States of one block type share a material number. */
export class Palette {
  readonly states: BlockState[] = [];
  /** Material number of each state id, for type-only comparisons. */
  readonly materials: number[] = [];
  private readonly ids = new Map<string, number>();
  private readonly materialIds = new Map<string, number>();

  constructor() {
    // Unwritten positions count as air wherever a type is compared.
    this.push({ name: "air", props: {} });
    this.ids.set("air", this.push({ name: "air", props: {} }));
  }

  id(state: BlockState): number {
    const key = stateKey(state);
    const known = this.ids.get(key);
    if (known !== undefined) return known;
    if (this.states.length > 0xffff) throw new Error("preview: more than 65535 block states");
    const id = this.push(state);
    this.ids.set(key, id);
    return id;
  }

  isAir(id: number): boolean {
    return AIR_NAMES.has((this.states[id] as BlockState).name);
  }

  private push(state: BlockState): number {
    let material = this.materialIds.get(state.name);
    if (material === undefined) {
      material = this.materialIds.size;
      this.materialIds.set(state.name, material);
    }
    this.states.push(state);
    this.materials.push(material);
    return this.states.length - 1;
  }
}

export interface Section {
  /** Section coordinates (block coordinates divided by 16). */
  cx: number;
  cy: number;
  cz: number;
  /** Palette ids, indexed by `(y << 8) | (z << 4) | x`. */
  data: Uint16Array;
}

/** The overworld's build height; writes outside it do nothing on a server. */
export const MIN_Y = -64;
export const MAX_Y = 319;
/** Beyond this the game has no blocks, and section keys would collide. */
const MAX_HORIZONTAL = 30_000_000;

export function inWorld(x: number, y: number, z: number): boolean {
  return y >= MIN_Y && y <= MAX_Y && Math.abs(x) <= MAX_HORIZONTAL && Math.abs(z) <= MAX_HORIZONTAL;
}

function sectionKey(cx: number, cy: number, cz: number): number {
  return ((cx + 0x200000) * 0x400000 + (cz + 0x200000)) * 64 + (cy + 32);
}

export class VoxelMap {
  private readonly byKey = new Map<number, Section>();
  private last: Section | undefined;

  constructor(readonly palette: Palette) {}

  sections(): Iterable<Section> {
    return this.byKey.values();
  }

  section(cx: number, cy: number, cz: number): Section | undefined {
    const last = this.last;
    if (last !== undefined && last.cx === cx && last.cy === cy && last.cz === cz) return last;
    const found = this.byKey.get(sectionKey(cx, cy, cz));
    if (found !== undefined) this.last = found;
    return found;
  }

  get(x: number, y: number, z: number): number {
    const s = this.section(x >> 4, y >> 4, z >> 4);
    if (s === undefined) return UNWRITTEN;
    return s.data[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)] as number;
  }

  /** Write one position. The caller checks {@link inWorld} first. */
  set(x: number, y: number, z: number, id: number): void {
    const s = this.sectionForWrite(x >> 4, y >> 4, z >> 4);
    s.data[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)] = id;
  }

  sectionForWrite(cx: number, cy: number, cz: number): Section {
    const found = this.section(cx, cy, cz);
    if (found !== undefined) return found;
    const created: Section = { cx, cy, cz, data: new Uint16Array(4096) };
    this.byKey.set(sectionKey(cx, cy, cz), created);
    this.last = created;
    return created;
  }

  /**
   * Counts per state id, and the boxes around the blocks that are
   * not air: one overall, and one per section to frame views by.
   */
  survey(): { counts: Map<number, number>; bounds: Bounds | null; parts: Bounds[] } {
    const tally = new Float64Array(this.palette.states.length);
    const air = this.palette.states.map((_, id) => this.palette.isAir(id));
    const parts: Bounds[] = [];
    for (const { cx, cy, cz, data } of this.byKey.values()) {
      const min: [number, number, number] = [Infinity, Infinity, Infinity];
      const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < 4096; i++) {
        const id = data[i] as number;
        if (air[id] === true) continue;
        (tally[id] as number)++;
        const x = cx * 16 + (i & 15);
        const y = cy * 16 + (i >> 8);
        const z = cz * 16 + ((i >> 4) & 15);
        if (x < min[0]) min[0] = x;
        if (y < min[1]) min[1] = y;
        if (z < min[2]) min[2] = z;
        if (x > max[0]) max[0] = x;
        if (y > max[1]) max[1] = y;
        if (z > max[2]) max[2] = z;
      }
      if (min[0] <= max[0]) parts.push({ min, max });
    }
    const counts = new Map<number, number>();
    tally.forEach((n, id) => {
      if (n > 0) counts.set(id, n);
    });
    return { counts, bounds: enclose(parts), parts };
  }
}

/** The box around some boxes; null when there are none. */
export function enclose(parts: readonly Bounds[]): Bounds | null {
  if (parts.length === 0) return null;
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const part of parts) {
    for (const a of [0, 1, 2] as const) {
      min[a] = Math.min(min[a], part.min[a]);
      max[a] = Math.max(max[a], part.max[a]);
    }
  }
  return { min, max };
}

/** The part of a box inside another, or null when they do not meet. */
export function intersect(a: Bounds, b: Bounds): Bounds | null {
  const min = a.min.map((v, i) => Math.max(v, b.min[i] as number)) as Bounds["min"];
  const max = a.max.map((v, i) => Math.min(v, b.max[i] as number)) as Bounds["max"];
  return min.every((v, i) => v <= (max[i] as number)) ? { min, max } : null;
}
