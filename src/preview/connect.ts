/**
 * Fences, panes and walls join their neighbours when a block is
 * placed with updates (`setBlockAt`, `setblock`, `fill`) and stay
 * lone posts when it is not (`paint`, the `strict` modes). Showing
 * that difference is half the point of previewing them.
 */
import { MAX_Y, type BlockState, type VoxelMap } from "./voxels.js";
import { isFullCube, shapeOf } from "./shapes.js";

type Direction = "north" | "south" | "east" | "west";

const DIRECTIONS: readonly (readonly [Direction, dx: number, dz: number, opposite: Direction])[] = [
  ["north", 0, -1, "south"],
  ["south", 0, 1, "north"],
  ["east", 1, 0, "west"],
  ["west", -1, 0, "east"],
];

type Family = "fence" | "pane" | "wall";

function familyOf(name: string): Family | null {
  if (name.endsWith("_fence")) return "fence";
  if (/(?:glass_pane|_bars)$/.test(name)) return "pane";
  if (name.endsWith("_wall")) return "wall";
  return null;
}

/** Full cubes that fences, panes and walls refuse to join all the same. */
const REFUSED = /leaves$|shulker_box$|^(?:barrier|carved_pumpkin|jack_o_lantern|melon|pumpkin)$/;

function joins(self: BlockState, family: Family, other: BlockState, facing: Direction): boolean {
  const otherFamily = familyOf(other.name);
  if (family === "fence") {
    if (otherFamily === "fence") {
      return (self.name === "nether_brick_fence") === (other.name === "nether_brick_fence");
    }
  } else if (otherFamily === "pane" || otherFamily === "wall") {
    return true;
  }
  if (family !== "pane" && other.name.endsWith("_fence_gate")) {
    const alongZ = /^(?:north|south)$/.test(other.props["facing"] ?? "north");
    return alongZ === (facing === "east" || facing === "west");
  }
  if (REFUSED.test(other.name)) return false;
  // A stair's tall side is a full face.
  if (other.name.endsWith("_stairs")) return (other.props["facing"] ?? "north") === facing;
  return isFullCube(other);
}

const JOINTS: ReadonlySet<string> = new Set(["north", "south", "east", "west", "up"]);

/** The state to write over a block with updates: over the same block, with the joints it has. */
export function keepJoints(map: VoxelMap, current: number, lone: number): number {
  const { states } = map.palette;
  const { name, props } = states[current] as BlockState;
  if (familyOf(name) === null || name !== (states[lone] as BlockState).name) return lone;
  const joints = Object.entries(props).filter(([prop]) => JOINTS.has(prop));
  return map.palette.id({ name, props: Object.fromEntries(joints) });
}

/**
 * Settle connections around a block that was just written: its
 * neighbours look at it again and, when `self`, it looks at them. A
 * block that changes by looking makes its own neighbours look, so one
 * placement can join up a whole row that was painted as lone posts.
 */
export function updateConnections(
  map: VoxelMap,
  x: number,
  y: number,
  z: number,
  self: boolean,
): void {
  // Blocks that must look again: x, y, z and the side to look at, or a constant below.
  const queue: number[] = [];
  const notifyNeighbours = (nx: number, ny: number, nz: number): void => {
    DIRECTIONS.forEach(([, dx, dz], side) => queue.push(nx - dx, ny, nz - dz, side));
    queue.push(nx, ny - 1, nz, ONLY_ABOVE);
  };
  if (self) settle(map, x, y, z, ALL_SIDES);
  notifyNeighbours(x, y, z);
  for (let i = 0; i < queue.length; i += 4) {
    const [nx, ny, nz, side] = queue.slice(i, i + 4) as [number, number, number, number];
    if (settle(map, nx, ny, nz, side)) notifyNeighbours(nx, ny, nz);
  }
}

const ALL_SIDES = -1;
const ONLY_ABOVE = -2;

/**
 * Recompute one side (or all) of the block at a position, and a
 * wall's dependence on what stands above it. True when it changed.
 */
function settle(map: VoxelMap, x: number, y: number, z: number, only: number): boolean {
  const { states } = map.palette;
  const state = states[map.get(x, y, z)] as BlockState;
  const family = familyOf(state.name);
  if (family === null || (family !== "wall" && only === ONLY_ABOVE)) return false;
  const props = { ...state.props };
  const none = family === "wall" ? "none" : "false";
  DIRECTIONS.forEach(([side, dx, dz, opposite], index) => {
    if (only !== ALL_SIDES && only !== index) return;
    const other = states[map.get(x + dx, y, z + dz)] as BlockState;
    const joined = joins(state, family, other, opposite);
    if (joined !== ((props[side] ?? none) !== none)) {
      props[side] = !joined ? none : family === "wall" ? "low" : "true";
    }
  });
  if (family === "wall") {
    settleHeight(props, states[y < MAX_Y ? map.get(x, y + 1, z) : 0] as BlockState);
  }
  const defaults = (side: string): string => (side === "up" ? "true" : none);
  const keys = Object.keys(props);
  if (keys.every((key) => props[key] === (state.props[key] ?? defaults(key)))) return false;
  map.set(x, y, z, map.palette.id({ name: state.name, props }));
  return true;
}

/** Blocks that keep a post under them although they do not cover it. */
const KEEPS_POST = /(?:^|_)torch$|_sign$|_banner$|_pressure_plate$|^tripwire$/;

/** The parts of a wall that reach up to the block above, seen from the top: x0, z0, x1, z1. */
const ARMS: Readonly<Record<Direction, readonly [number, number, number, number]>> = {
  north: [7, 0, 9, 8],
  south: [7, 8, 9, 16],
  east: [8, 7, 16, 9],
  west: [0, 7, 8, 9],
};

/** A wall's arms rise under a block that covers them; a straight wall has no post of its own. */
function settleHeight(props: Record<string, string>, above: BlockState): void {
  // An arm and the post above it are separate boxes, so ask for every sixteenth.
  const boxes = shapeOf(above).filter((box) => box[1] === 0);
  const covered = ([x0, z0, x1, z1]: readonly [number, number, number, number]): boolean => {
    if (boxes.length === 0) return false;
    for (let x = x0; x < x1; x++) {
      for (let z = z0; z < z1; z++) {
        if (!boxes.some((b) => b[0] <= x && b[3] > x && b[2] <= z && b[5] > z)) return false;
      }
    }
    return true;
  };
  const on = (side: Direction): boolean => (props[side] ?? "none") !== "none";
  for (const side of Object.keys(ARMS) as Direction[]) {
    if (on(side)) props[side] = covered(ARMS[side]) ? "tall" : "low";
  }
  const tall = (a: Direction, b: Direction): boolean => props[a] === "tall" && props[b] === "tall";
  const crooked = on("north") !== on("south") || on("east") !== on("west");
  const lone = !on("north") && !on("south") && !on("east") && !on("west");
  const post =
    (familyOf(above.name) === "wall" && above.props["up"] !== "false") ||
    lone ||
    crooked ||
    (!tall("north", "south") &&
      !tall("east", "west") &&
      (KEEPS_POST.test(above.name) || covered([7, 7, 9, 9])));
  props["up"] = String(post);
}
