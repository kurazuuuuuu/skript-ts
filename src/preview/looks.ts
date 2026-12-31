/** How each block state of a palette is drawn. */
import { blockColor, type BlockColor } from "./colors.js";
import { PLANT_SHEETS, isFullCube, isPlant, shapeOf, type Box } from "./shapes.js";
import type { BlockTextures, TextureSource } from "./textures.js";
import type { BlockState, Palette } from "./voxels.js";

export interface Look {
  /** Boxes in sixteenths of a block; none when the block is invisible. */
  boxes: readonly Box[];
  color: BlockColor;
  /** Below 1 for see-through blocks such as glass and water. */
  alpha: number;
  /** An opaque full cube: covers its neighbours' faces and blocks light. */
  solid: boolean;
  /** Light sources are drawn at full brightness. */
  glows: boolean;
  /** The user's own textures, when given; null draws plain colors. */
  textures: BlockTextures | null;
}

/** For a name without a color, which evaluation should never let through. */
const UNKNOWN_COLOR: BlockColor = { side: 0xcc66cc, top: 0xcc66cc, bottom: 0xcc66cc };

const GLOWS =
  /froglight$|lantern$|torch$|^(?:glowstone|shroomlight|end_rod|beacon|lava|fire|soul_fire|campfire|soul_campfire|nether_portal|magma_block)$/;

function alphaOf(name: string): number {
  if (name === "water" || name === "bubble_column") return 0.6;
  if (name === "tinted_glass") return 0.75;
  if (/glass(?:_pane)?$/.test(name)) return 0.4;
  if (name === "ice" || name === "frosted_ice" || name === "nether_portal") return 0.7;
  if (name === "slime_block" || name === "honey_block") return 0.75;
  return 1;
}

function lookOf(state: BlockState, source: TextureSource | null): Look {
  const { name } = state;
  const textures = source?.block(state) ?? null;
  const alpha = alphaOf(name);
  const boxes = textures !== null && isPlant(name) ? PLANT_SHEETS : shapeOf(state);
  return {
    boxes,
    color: blockColor(name) ?? UNKNOWN_COLOR,
    alpha,
    solid: alpha === 1 && isFullCube(state) && textures?.cutout !== true,
    glows: GLOWS.test(name),
    textures,
  };
}

/** One look per palette id. */
export function looksOf(palette: Palette, source: TextureSource | null = null): Look[] {
  return palette.states.map((state) => lookOf(state, source));
}
