/**
 * The states that Minecraft works out from the blocks around: which
 * sides of a fence, wall, pane or bars are joined, the post of a wall,
 * the corner shape of stairs, the lowered gate between walls. A
 * migration is written without block updates, so the server would leave
 * them as they are written; here they are worked out when a Ver. is made.
 *
 * connect-table.ts holds what was measured on a server. The rules below
 * are checked against scenes that a server worked out
 * (tests/world-connect.test.ts).
 */
import { SECTION_CELLS, sectionCoords, type WorldCanvas } from "./canvas.js";
import { JOINS } from "./connect-table.js";

/** The block at a position of the world on the server; null where there is no saved chunk. */
export type WorldReader = (x: number, y: number, z: number) => string | null;

/** A block outside the drawing that has to change to join one inside. */
export interface OutsideBlock {
  x: number;
  y: number;
  z: number;
  before: string;
  after: string;
}

export interface ConnectResult {
  /** How many drawn blocks got states that were not written. */
  drawn: number;
  outside: OutsideBlock[];
}

type Kind = "fence" | "nether" | "wall" | "pane" | "gate" | "stairs";

const SIDES = ["north", "east", "south", "west"] as const;
type Side = (typeof SIDES)[number];
const STEP: Readonly<Record<Side, readonly [x: number, z: number]>> = {
  north: [0, -1],
  east: [1, 0],
  south: [0, 1],
  west: [-1, 0],
};
const opposite = (side: Side): Side => SIDES[(SIDES.indexOf(side) + 2) % 4] as Side;
const leftOf = (side: Side): Side => SIDES[(SIDES.indexOf(side) + 3) % 4] as Side;
const sameAxis = (a: Side, b: Side): boolean => a === b || a === opposite(b);

function kindOf(name: string): Kind | null {
  if (name === "nether_brick_fence") return "nether";
  if (name.endsWith("_fence")) return "fence";
  if (name.endsWith("_wall")) return "wall";
  if (name.endsWith("_bars") || name.endsWith("_pane")) return "pane";
  if (name.endsWith("_fence_gate")) return "gate";
  return name.endsWith("_stairs") ? "stairs" : null;
}

/** What a block does to those beside and below it; sides as bits, north first. */
interface Joins {
  fence: number;
  nether: number;
  wall: number;
  pane: number;
  /** Above a wall: the sides that go all the way up. */
  tall: number;
  /** Above a wall: the post shows, for the bits north-south, east-west and all four. */
  post: number;
}

const NOTHING: Joins = { fence: 0, nether: 0, wall: 0, pane: 0, tall: 0, post: 0 };

interface TableEntry {
  /** The states that matter, with the value they have when none is written. */
  keys: (readonly [name: string, usual: string])[];
  rows: ReadonlyMap<string, Joins>;
}

let table: Map<string, TableEntry> | undefined;

function joinsTable(): ReadonlyMap<string, TableEntry> {
  if (table !== undefined) return table;
  table = new Map();
  for (const [states, rows, blocks] of JOINS) {
    const keys = states
      .split(" ")
      .filter((s) => s !== "")
      .map((s) => s.split("=") as [string, string]);
    const decoded = new Map(
      rows.split(" ").map((row) => {
        const [values, joins] = row.split(":") as [string, string];
        const [fence, nether, wall, pane, tall, post] = joins
          .split("")
          .map((c) => parseInt(c, 16)) as [number, number, number, number, number, number];
        return [values, { fence, nether, wall, pane, tall, post }] as const;
      }),
    );
    for (const block of blocks.split(" ")) table.set(block, { keys, rows: decoded });
  }
  return table;
}

interface Block {
  text: string;
  name: string;
  kind: Kind | null;
  /** The states that are written. */
  states: ReadonlyMap<string, string>;
  joins: Joins;
}

const blocks = new Map<string, Block>();

function parse(text: string): Block {
  const known = blocks.get(text);
  if (known !== undefined) return known;
  const [name, written] = text.replace("]", "").split("[") as [string, string?];
  const states = new Map(
    (written ?? "")
      .split(",")
      .filter((s) => s !== "")
      .map((s) => s.split("=") as [string, string]),
  );
  const entry = joinsTable().get(name);
  const values = entry?.keys.map(([key, usual]) => states.get(key) ?? usual).join(",") ?? "";
  const block = {
    text,
    name,
    kind: kindOf(name),
    states,
    joins: entry?.rows.get(values) ?? NOTHING,
  };
  blocks.set(text, block);
  return block;
}

const USUAL: Readonly<Record<string, string>> = {
  in_wall: "false",
  shape: "straight",
  up: "true",
};

/** The block with the states worked out, where they are not what it has anyway. */
function withStates(block: Block, found: ReadonlyMap<string, string>): string {
  const all = new Map(block.states);
  for (const [key, value] of found) {
    const usual = USUAL[key] ?? (block.kind === "wall" ? "none" : "false");
    if (value === usual) all.delete(key);
    else all.set(key, value);
  }
  if (all.size === 0) return block.name;
  const states = [...all].map(([key, value]) => `${key}=${value}`).sort();
  return `${block.name}[${states.join(",")}]`;
}

type Around = (dx: number, dy: number, dz: number) => Block;

const beside = (around: Around, side: Side): Block => around(STEP[side][0], 0, STEP[side][1]);

const facingOf = (block: Block): Side => (block.states.get("facing") ?? "north") as Side;
const halfOf = (block: Block): string => block.states.get("half") ?? "bottom";

/** Stairs turn a corner with the stairs behind or in front of them that face across. */
function stairsShape(block: Block, around: Around): string {
  const facing = facingOf(block);
  const turns = (ends: "outer" | "inner", at: Side): string | null => {
    const other = beside(around, at);
    if (other.kind !== "stairs" || halfOf(other) !== halfOf(block)) return null;
    const turn = facingOf(other);
    if (sameAxis(turn, facing)) return null;
    // Not when the row goes on there.
    const next = beside(around, ends === "outer" ? opposite(turn) : turn);
    const goesOn =
      next.kind === "stairs" && facingOf(next) === facing && halfOf(next) === halfOf(block);
    return goesOn ? null : `${ends}_${turn === leftOf(facing) ? "left" : "right"}`;
  };
  return turns("outer", facing) ?? turns("inner", opposite(facing)) ?? "straight";
}

/**
 * The states of a block that come from those around it. `known` are the
 * ones to leave alone, as the author wrote them.
 */
function statesFrom(
  block: Block,
  around: Around,
  known: ReadonlyMap<string, string>,
): Map<string, string> {
  const found = new Map<string, string>();
  const { kind } = block;
  if (kind === "stairs") {
    if (!known.has("shape")) found.set("shape", stairsShape(block, around));
  } else if (kind === "gate") {
    const facing = facingOf(block);
    const ends = [leftOf(facing), opposite(leftOf(facing))];
    const lowered = ends.some((side) => beside(around, side).kind === "wall");
    if (!known.has("in_wall")) found.set("in_wall", String(lowered));
  } else if (kind !== null) {
    const above = kind === "wall" ? around(0, 1, 0).joins : NOTHING;
    const sides = SIDES.map((side, i) => {
      const written = known.get(side);
      if (written !== undefined) return written;
      const joined = ((beside(around, side).joins[kind] >> i) & 1) === 1;
      const value =
        kind !== "wall"
          ? String(joined)
          : !joined
            ? "none"
            : (above.tall >> i) & 1
              ? "tall"
              : "low";
      found.set(side, value);
      return value;
    });
    if (kind === "wall" && !known.has("up")) found.set("up", String(hasPost(sides, above.post)));
  }
  return found;
}

/** A wall has a post, except in a straight line or a full cross with nothing on top that asks for one. */
function hasPost(sides: readonly string[], post: number): boolean {
  const [north, east, south, west] = sides.map((side) => side !== "none");
  if (north !== south || east !== west || !(north || east)) return true;
  return ((post >> (!east ? 0 : !north ? 1 : 2)) & 1) === 1;
}

/**
 * Fill in, on a finished canvas, the states that were left out of
 * fences, walls, panes, bars, gates and stairs. A cell that is not drawn
 * counts as what `world` reads there, else as its base block.
 *
 * With `previous`, the blocks of `world` beside what changed since that
 * Ver. are worked out as well, and returned instead of drawn, unless
 * `outside` is false.
 */
export function connectBlocks(
  canvas: WorldCanvas,
  options: {
    world?: WorldReader | undefined;
    previous?: WorldCanvas | undefined;
    outside?: boolean;
  } = {},
): ConnectResult {
  const { world, previous } = options;
  const outside = new Map<string, OutsideBlock>();
  // What a cell that is not drawn holds once the Ver. is applied.
  // A base that only knows the drawn range throws beside it; such
  // a cell has no base block there, so it reads as air (issue #255).
  const undrawn = (x: number, y: number, z: number): string => {
    const base = baseOf(canvas, x, y, z);
    const before = previous?.get(x, y, z) ?? base;
    return before === base ? (world?.(x, y, z) ?? base) : base;
  };
  const at = (x: number, y: number, z: number): string =>
    canvas.get(x, y, z) ?? outside.get(`${x},${y},${z}`)?.after ?? undrawn(x, y, z);

  const settle = (cells: Cell[]): void => {
    // Stairs first: their shape decides what joins them. Then from the top
    // down: a wall looks at what the block above it has become.
    cells.sort(
      (a, b) => Number(b.block.kind === "stairs") - Number(a.block.kind === "stairs") || b.y - a.y,
    );
    // Once is enough, except for a few that look at each other.
    for (let pass = 0, moved = true; moved && pass < 4; pass++) {
      moved = false;
      for (const cell of cells) {
        const { x, y, z, block, changed } = cell;
        const around: Around = (dx, dy, dz) => parse(at(x + dx, y + dy, z + dz));
        const after =
          changed === undefined
            ? withStates(block, statesFrom(block, around, block.states))
            : outsideText(block, around, changed);
        if (after === cell.after) continue;
        cell.after = after;
        moved = true;
        if (changed === undefined) canvas.set(x, y, z, after);
        else if (after === block.text) outside.delete(`${x},${y},${z}`);
        else outside.set(`${x},${y},${z}`, { x, y, z, before: cell.before ?? block.text, after });
      }
    }
  };
  const drawn = drawnCells(canvas);
  settle(drawn);
  if (world !== undefined && previous !== undefined && options.outside !== false) {
    // Only now can what is drawn be compared with the last Ver., which is connected.
    const beside = outsideCells(canvas, previous, undrawn);
    if (beside.length > 0) settle([...drawn, ...beside]);
  }
  return {
    drawn: drawn.filter((cell) => cell.after !== cell.block.text).length,
    outside: [...outside.values()],
  };
}

/**
 * A block outside keeps what it is, except towards what changed: there
 * it joins, or lets go, as if the block beside it had been placed by hand.
 */
function outsideText(block: Block, around: Around, changed: Changed): string {
  const { kind, states } = block;
  if (kind === "stairs" || kind === "gate") {
    return withStates(block, statesFrom(block, around, NO_STATES));
  }
  const tall = changed.above ? around(0, 1, 0).joins.tall : null;
  const kept = new Map<string, string>();
  SIDES.forEach((side, i) => {
    if (changed.sides.includes(side)) return;
    const value = states.get(side) ?? (kind === "wall" ? "none" : "false");
    const height = ((tall ?? 0) >> i) & 1 ? "tall" : "low";
    kept.set(side, kind === "wall" && tall !== null && value !== "none" ? height : value);
  });
  return withStates(block, new Map([...kept, ...statesFrom(block, around, kept)]));
}

/** The written states that come from the blocks around. */
const workedOut = (block: Block): ReadonlyMap<string, string> =>
  new Map(
    [...block.states].filter(([key]) =>
      block.kind === "stairs"
        ? key === "shape"
        : block.kind === "gate"
          ? key === "in_wall"
          : key === "up" || (SIDES as readonly string[]).includes(key),
    ),
  );

const NO_STATES: ReadonlyMap<string, string> = new Map();

/** The base block at a position, or air where the base function has no answer there. */
function baseOf(canvas: WorldCanvas, x: number, y: number, z: number): string {
  try {
    return canvas.baseAt(x, y, z);
  } catch {
    return "air";
  }
}

/** Where something drawn changed, seen from a block outside. */
interface Changed {
  sides: Side[];
  above: boolean;
}

interface Cell {
  x: number;
  y: number;
  z: number;
  /** As it was drawn, or as it is in the world. */
  block: Block;
  after: string;
  /** Only for a block outside the drawing. */
  changed?: Changed;
  /**
   * Only for a cell the last Ver. drew and this one gives up: what it was
   * drawn as. The outside pair is then that block to the base block
   * worked out, replacing the diff's pair to the plain base.
   */
  before?: string;
}

function drawnCells(canvas: WorldCanvas): Cell[] {
  const blocksById = canvas.palette.map((text) => (text === "" ? null : parse(text)));
  const cells: Cell[] = [];
  forEachCell(
    canvas,
    (id) => blocksById[id]?.kind != null,
    (x, y, z, id) => {
      const block = blocksById[id] as Block;
      cells.push({ x, y, z, block, after: block.text });
    },
  );
  return cells;
}

/** The blocks of the world that touch a cell which is not what it was in `previous`. */
function outsideCells(
  canvas: WorldCanvas,
  previous: WorldCanvas,
  undrawn: (x: number, y: number, z: number) => string,
): Cell[] {
  const found = new Map<string, Cell & { changed: Changed }>();
  const look = (x: number, y: number, z: number, from: Side | "above"): void => {
    if (canvas.get(x, y, z) !== null) return;
    const key = `${x},${y},${z}`;
    let cell = found.get(key);
    if (cell === undefined) {
      const saved = parse(undrawn(x, y, z));
      if (saved.kind === null) return;
      // The file may spell out what the block has anyway.
      const block = parse(withStates(saved, workedOut(saved)));
      cell = { x, y, z, block, after: block.text, changed: { sides: [], above: false } };
      // A cell the last Ver. drew with something other than its base is
      // given up: the diff turns it back into its base, but the pair
      // here goes from what it was drawn as to that base worked out, so
      // a base that joins (a fence, a wall) joins both ways instead of
      // only from its neighbours. Naming the drawn block as `before`
      // is what keeps the pair from masking the removal (issue #255):
      // the pair replaces the diff's, it does not pretend the cell was
      // never drawn (issue #299).
      const before = previous.get(x, y, z);
      if (before !== null && before !== baseOf(canvas, x, y, z)) cell.before = before;
      found.set(key, cell);
    }
    if (from === "above") cell.changed.above = true;
    else cell.changed.sides.push(from);
  };
  const visit = (x: number, y: number, z: number): void => {
    for (const side of SIDES) look(x + STEP[side][0], y, z + STEP[side][1], opposite(side));
    look(x, y - 1, z, "above");
  };
  const drawn = (id: number): boolean => id !== 0;
  forEachCell(canvas, drawn, (x, y, z, id) => {
    if (previous.get(x, y, z) !== canvas.palette[id]) visit(x, y, z);
  });
  // A cell that is no longer drawn becomes its base block, unless it is that already.
  forEachCell(previous, drawn, (x, y, z, id) => {
    if (canvas.get(x, y, z) !== null) return;
    if (previous.palette[id] !== baseOf(canvas, x, y, z)) visit(x, y, z);
  });
  return [...found.values()];
}

/** Visit the cells whose palette id passes, skipping sections of one id that does not. */
function forEachCell(
  canvas: WorldCanvas,
  passes: (id: number) => boolean,
  visit: (x: number, y: number, z: number, id: number) => void,
): void {
  for (const [key, section] of canvas.sectionMap) {
    if (typeof section === "number" && !passes(section)) continue;
    const [sx, sy, sz] = sectionCoords(key);
    for (let i = 0; i < SECTION_CELLS; i++) {
      const id = typeof section === "number" ? section : (section[i] as number);
      if (passes(id)) visit(sx * 16 + (i & 15), sy * 16 + (i >> 8), sz * 16 + ((i >> 4) & 15), id);
    }
  }
}
