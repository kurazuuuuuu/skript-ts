/**
 * Approximate block shapes as axis-aligned boxes in sixteenths of
 * a block. Enough to tell a slab, a stair, a fence or a torch from
 * a full cube; crossed plants and fine models are simplified.
 */
import type { BlockState } from "./voxels.js";

export type Box = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];

export const FULL_BOX: Box = [0, 0, 0, 16, 16, 16];
const FULL: readonly Box[] = [FULL_BOX];
const NOTHING: readonly Box[] = [];

type Props = Readonly<Record<string, string>>;
type Facing = "north" | "east" | "south" | "west";

/** Turn a box drawn for a north-facing block toward another direction. */
function turn([x0, y0, z0, x1, y1, z1]: Box, facing: string): Box {
  switch (facing) {
    case "east":
      return [16 - z1, y0, x0, 16 - z0, y1, x1];
    case "south":
      return [16 - x1, y0, 16 - z1, 16 - x0, y1, 16 - z0];
    case "west":
      return [z0, y0, 16 - x1, z1, y1, 16 - x0];
    default:
      return [x0, y0, z0, x1, y1, z1];
  }
}

/** Tip a box drawn standing on the floor so that it points toward `facing`. */
function point(box: Box, facing: string): Box {
  const [x0, y0, z0, x1, y1, z1] = box;
  if (facing === "up") return box;
  if (facing === "down") return [x0, 16 - y1, z0, x1, 16 - y0, z1];
  return turn([x0, z0, 16 - y1, x1, z1, 16 - y0], facing);
}

function alongAxis([x0, y0, z0, x1, y1, z1]: Box, axis: string | undefined): Box {
  if (axis === "x") return [y0, x0, z0, y1, x1, z1];
  if (axis === "z") return [x0, z0, y0, x1, z1, y1];
  return [x0, y0, z0, x1, y1, z1];
}

const isOn = (value: string | undefined): boolean => value !== undefined && value !== "false";

function stairs(props: Props): readonly Box[] {
  const top = props["half"] === "top";
  const [stepLow, stepHigh] = top ? [0, 8] : [8, 16];
  const base: Box = top ? [0, 8, 0, 16, 16, 16] : [0, 0, 0, 16, 8, 16];
  const back: Box = [0, stepLow, 0, 16, stepHigh, 8];
  const corner = (x: number, z: number): Box => [x, stepLow, z, x + 8, stepHigh, z + 8];
  // Drawn facing north: the tall half is at the north side.
  const step: Record<string, readonly Box[]> = {
    straight: [back],
    inner_left: [back, corner(0, 8)],
    inner_right: [back, corner(8, 8)],
    outer_left: [corner(0, 0)],
    outer_right: [corner(8, 0)],
  };
  const boxes = step[props["shape"] ?? "straight"] ?? [back];
  return [base, ...boxes.map((box) => turn(box, props["facing"] ?? "north"))];
}

/** Arms toward the joined sides, drawn northward and turned. */
function arms(props: Props, arm: (value: string) => readonly Box[]): Box[] {
  const sides: readonly Facing[] = ["north", "east", "south", "west"];
  return sides.flatMap((side) => {
    const value = props[side];
    if (value === undefined || value === "false" || value === "none") return [];
    return arm(value).map((box) => turn(box, side));
  });
}

/** A three-pixel panel at the side a door or trapdoor leans against. */
function panel(facing: string): Box {
  return turn([0, 0, 13, 16, 16, 16], facing);
}

const CLOCKWISE: Readonly<Record<string, Facing>> = {
  north: "east",
  east: "south",
  south: "west",
  west: "north",
};
const COUNTERCLOCKWISE: Readonly<Record<string, Facing>> = {
  north: "west",
  west: "south",
  south: "east",
  east: "north",
};

function door(props: Props): readonly Box[] {
  const facing = props["facing"] ?? "north";
  if (!isOn(props["open"])) return [panel(facing)];
  const swung = props["hinge"] === "right" ? COUNTERCLOCKWISE[facing] : CLOCKWISE[facing];
  return [panel(swung ?? "north")];
}

function trapdoor(props: Props): readonly Box[] {
  if (isOn(props["open"])) return [panel(props["facing"] ?? "north")];
  return [props["half"] === "top" ? [0, 13, 0, 16, 16, 16] : [0, 0, 0, 16, 3, 16]];
}

/** Thin sheets on the faces a vine-like block covers. */
function sheets(props: Props): readonly Box[] {
  const out = arms(props, () => [[0, 0, 0, 16, 16, 1]]);
  if (isOn(props["up"])) out.push([0, 15, 0, 16, 16, 16]);
  if (isOn(props["down"])) out.push([0, 0, 0, 16, 1, 16]);
  return out;
}

const flat = (height: number): readonly Box[] => [[0, 0, 0, 16, height, 16]];
const post = (from: number, to: number, height: number): Box => [from, 0, from, to, height, to];

const PLANT =
  /^(?:short_grass|tall_grass|fern|large_fern|bush|firefly_bush|short_dry_grass|tall_dry_grass|dead_bush|dandelion|poppy|blue_orchid|allium|azure_bluet|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|torchflower|pitcher_plant|sunflower|lilac|rose_bush|peony|open_eyeblossom|closed_eyeblossom|cactus_flower|sweet_berry_bush|nether_sprouts|nether_wart|wheat|carrots|potatoes|beetroots|torchflower_crop|pitcher_crop|sugar_cane|kelp|kelp_plant|seagrass|tall_seagrass|small_dripleaf|cobweb|hanging_roots|spore_blossom|pale_hanging_moss|mangrove_propagule|bamboo_sapling|pointed_dripstone|frogspawn)$|_(?:sapling|tulip|roots|fungus|stem_plant|vines|vines_plant|amethyst_bud|cluster|coral|coral_fan|coral_wall_fan)$|^(?:red|brown)_mushroom$|^(?:pumpkin|melon|attached_pumpkin|attached_melon)_stem$/;

/** A plant drawn from crossed sheets in game. Textured renders use the sheets, plain ones a tuft. */
export function isPlant(name: string): boolean {
  return PLANT.test(name) && !name.endsWith("mangrove_roots");
}

type Rule = readonly [name: RegExp, shape: (props: Props, name: string) => readonly Box[]];

/** First match wins; a block no rule matches is a full cube. */
const RULES: readonly Rule[] = [
  [/^(?:cave_|void_)?air$|^(?:barrier|light|structure_void|moving_piston)$/, () => NOTHING],
  [
    /_slab$/,
    ({ type }) => (type === "double" ? FULL : type === "top" ? [[0, 8, 0, 16, 16, 16]] : flat(8)),
  ],
  [/_stairs$/, stairs],
  [
    /_fence$/,
    (props) => [
      post(6, 10, 16),
      ...arms(props, () => [
        [7, 12, 0, 9, 15, 6],
        [7, 6, 0, 9, 9, 6],
      ]),
    ],
  ],
  [
    /_fence_gate$/,
    (props) => {
      const facing = props["facing"] ?? "north";
      const y = isOn(props["in_wall"]) ? -3 : 0;
      const posts: Box[] = [
        [0, 5 + y, 7, 2, 16 + y, 9],
        [14, 5 + y, 7, 16, 16 + y, 9],
      ];
      const bars: Box[] = isOn(props["open"])
        ? [
            [0, 6 + y, 0, 2, 15 + y, 7],
            [14, 6 + y, 0, 16, 15 + y, 7],
          ]
        : [
            [2, 6 + y, 7, 14, 9 + y, 9],
            [2, 12 + y, 7, 14, 15 + y, 9],
          ];
      return [...posts, ...bars].map((box) => turn(box, facing));
    },
  ],
  [
    /_wall$/,
    (props) => [
      ...(props["up"] === "false" ? [] : [post(4, 12, 16)]),
      ...arms(props, (height) => [
        // A straight run has no post, so its arms meet in the middle.
        [5, 0, 0, 11, height === "tall" ? 16 : 14, props["up"] === "false" ? 8 : 4],
      ]),
    ],
  ],
  [
    /(?:glass_pane|_bars)$/,
    (props) => [post(7, 9, 16), ...arms(props, () => [[7, 0, 0, 9, 16, 7]])],
  ],
  [/trapdoor$/, trapdoor],
  [/_door$/, door],
  [/_carpet$/, () => flat(1)],
  [/^(?:leaf_litter|pink_petals|wildflowers|lily_pad|redstone_wire)$|rail$/, () => flat(1)],
  [/^(?:repeater|comparator)$/, () => flat(2)],
  [/^snow$/, ({ layers }) => flat(2 * Math.min(8, Number(layers ?? 1) || 1))],
  [/_pressure_plate$/, () => [[1, 0, 1, 15, 1, 15]]],
  [
    /_button$|^lever$/,
    (props) => {
      const lying: Box = [5, 0, 6, 11, 2, 10];
      if (props["face"] === "floor") return [turn(lying, props["facing"] ?? "north")];
      if (props["face"] === "ceiling") return [point(lying, "down")];
      return [point(lying, props["facing"] ?? "north")];
    },
  ],
  [/^(?:soul_|redstone_|copper_)?torch$/, () => [post(7, 9, 10)]],
  [/wall_torch$/, ({ facing }) => [turn([7, 3, 11, 9, 13, 14], facing ?? "north")]],
  [
    /^(?:soul_|.*copper_)?lantern$/,
    ({ hanging }) =>
      isOn(hanging)
        ? [
            [5, 1, 5, 11, 8, 11],
            [7, 8, 7, 9, 16, 9],
          ]
        : [
            [5, 0, 5, 11, 7, 11],
            [6, 7, 6, 10, 9, 10],
          ],
  ],
  [/_chain$/, ({ axis }) => [alongAxis([7, 0, 7, 9, 16, 9], axis)]],
  [/^end_rod$|lightning_rod$/, ({ facing }) => [point([7, 0, 7, 9, 16, 9], facing ?? "up")]],
  [/candle_cake$/, () => [[1, 0, 1, 15, 8, 15], post(7, 9, 14)]],
  [/candle$/, ({ candles }) => [Number(candles ?? 1) > 1 ? [5, 0, 5, 11, 6, 11] : post(7, 9, 6)]],
  [/^ladder$/, ({ facing }) => [turn([0, 0, 13, 16, 16, 16], facing ?? "north")]],
  [/^(?:vine|glow_lichen|sculk_vein|resin_clump)$/, sheets],
  [/_wall_hanging_sign$/, ({ facing }) => [turn([1, 0, 7, 15, 10, 9], facing ?? "north")]],
  [/_hanging_sign$/, () => [[1, 0, 7, 15, 10, 9]]],
  [/_wall_sign$/, ({ facing }) => [turn([0, 4, 14, 16, 12, 16], facing ?? "north")]],
  [/_sign$/, () => [post(7, 9, 9), [0, 9, 7, 16, 16, 9]]],
  [/_wall_banner$/, ({ facing }) => [turn([1, 0, 14, 15, 15, 16], facing ?? "north")]],
  [/_banner$/, () => [post(7, 9, 16), [1, 3, 6, 15, 16, 7]]],
  [
    /^(?:potted_.*|flower_pot)$/,
    (_, name) => (name === "flower_pot" ? [post(5, 11, 6)] : [post(5, 11, 6), post(6, 10, 14)]),
  ],
  [/_bed$/, () => [[0, 3, 0, 16, 9, 16]]],
  [/chest$/, () => [[1, 0, 1, 15, 14, 15]]],
  [
    /(?:_skull|_head)$/,
    ({ facing }, name) => {
      if (name === "piston_head") return [point([0, 12, 0, 16, 16, 16], facing ?? "north")];
      if (name.includes("_wall_")) return [turn([4, 4, 8, 12, 12, 16], facing ?? "north")];
      return [[4, 0, 4, 12, 8, 12]];
    },
  ],
  [/_shelf$/, ({ facing }) => [turn([0, 0, 11, 16, 16, 16], facing ?? "north")]],
  [/^(?:farmland|dirt_path)$/, () => flat(15)],
  [/^(?:water|lava)$/, () => FULL],
  [/^(?:soul_)?campfire$/, () => flat(7)],
  [/^(?:enchanting_table)$/, () => flat(12)],
  [/^end_portal_frame$/, () => flat(13)],
  [/^daylight_detector$/, () => flat(6)],
  [/^stonecutter$/, () => flat(9)],
  [/sculk_(?:sensor|shrieker)$/, () => flat(8)],
  [/^cake$/, () => [[1, 0, 1, 15, 8, 15]]],
  [/^honey_block$/, () => [[1, 0, 1, 15, 15, 15]]],
  [/^cactus$/, () => [[1, 0, 1, 15, 16, 15]]],
  [
    /anvil$/,
    () => [
      [2, 0, 2, 14, 10, 14],
      [0, 10, 3, 16, 16, 13],
    ],
  ],
  [/^hopper$/, () => [[0, 10, 0, 16, 16, 16], [4, 4, 4, 12, 10, 12], post(6, 10, 4)]],
  [
    /^lectern$/,
    () => [
      [0, 0, 0, 16, 2, 16],
      [4, 2, 4, 12, 14, 12],
      [0, 12, 1, 16, 15, 15],
    ],
  ],
  [/^(?:grindstone|bell)$/, () => [[3, 4, 3, 13, 16, 13]]],
  [/^brewing_stand$/, () => [[1, 0, 1, 15, 2, 15], post(7, 9, 14)]],
  [/^(?:conduit|heavy_core)$/, () => [post(4, 12, 8)]],
  [/^(?:sea_pickle|turtle_egg)$/, () => [post(5, 11, 6)]],
  [/^(?:sniffer_egg|dragon_egg|decorated_pot|dried_ghast)$/, () => [post(1, 15, 16)]],
  [/copper_golem_statue$/, () => [post(4, 12, 14)]],
  [/^bamboo$/, () => [post(6, 10, 16)]],
  [/^chorus_plant$/, () => [post(4, 12, 16)]],
  [/^cocoa$/, ({ facing }) => [turn([5, 5, 1, 11, 12, 7], facing ?? "north")]],
  [/^(?:flowering_)?azalea$/, () => [[0, 8, 0, 16, 16, 16], post(7, 9, 8)]],
  [/^big_dripleaf$/, () => [[0, 11, 0, 16, 15, 16], post(7, 9, 11)]],
  [/^big_dripleaf_stem$/, () => [post(7, 9, 16)]],
  [
    /^scaffolding$/,
    () => [
      [0, 14, 0, 16, 16, 16],
      [0, 0, 0, 2, 14, 2],
      [14, 0, 0, 16, 14, 2],
      [0, 0, 14, 2, 14, 16],
      [14, 0, 14, 16, 14, 16],
    ],
  ],
  [/^tripwire$/, () => [[0, 1, 7, 16, 2, 9]]],
  [/^tripwire_hook$/, ({ facing }) => [turn([6, 1, 10, 10, 9, 16], facing ?? "north")]],
  [/^nether_portal$/, ({ axis }) => [axis === "z" ? [6, 0, 0, 10, 16, 16] : [0, 0, 6, 16, 16, 10]]],
  [/^end_portal$/, () => [[0, 6, 0, 16, 12, 16]]],
  [/^(?:soul_)?fire$/, () => [post(3, 13, 14)]],
];

/** The boxes a state is drawn with; none for blocks that are invisible in game. */
export function shapeOf(state: BlockState): readonly Box[] {
  if (isPlant(state.name)) return [post(4, 12, 13)];
  for (const [name, shape] of RULES)
    if (name.test(state.name)) return shape(state.props, state.name);
  return FULL;
}

/** Crossed sheets, axis-aligned so the renderer needs no diagonal faces. */
export const PLANT_SHEETS: readonly Box[] = [
  [0, 0, 8, 16, 16, 8],
  [8, 0, 0, 8, 16, 16],
];

export function isFullCube(state: BlockState): boolean {
  const boxes = shapeOf(state);
  return (
    boxes.length === 1 && boxes[0] !== undefined && boxes[0].every((v, i) => v === FULL_BOX[i])
  );
}
