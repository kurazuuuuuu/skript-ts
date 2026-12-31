/**
 * Plain block colors for the preview.
 *
 * How this table was made: the values are hand-picked
 * approximations of what each block looks like ("oak planks: a
 * light brown"), kept to sixteen steps per channel (0x11 apart).
 * No game file, resource pack or published color list was read,
 * sampled or averaged to make it. `skript-ts preview --textures
 * <client.jar>` shows the real textures instead, from the user's
 * own copy of the game.
 *
 * The table covers exactly the block types of Minecraft 1.21.11.
 * That makes {@link blockColor} double as the "can this material
 * be placed" test: an item such as `diamond sword` has no color.
 */

/** A face color as 0xRRGGBB. */
export type Rgb = number;

export interface BlockColor {
  side: Rgb;
  top: Rgb;
  bottom: Rgb;
}

/** The sixteen dyes, and the terracotta each one stains. */
const DYES: Readonly<Record<string, readonly [dye: Rgb, terracotta: Rgb]>> = {
  white: [0xeeeeee, 0xccaa99],
  light_gray: [0x999999, 0x886666],
  gray: [0x444455, 0x333322],
  black: [0x111122, 0x221111],
  brown: [0x774422, 0x553322],
  red: [0xaa2222, 0x884433],
  orange: [0xee7711, 0x995522],
  yellow: [0xeecc33, 0xbb8822],
  lime: [0x77bb22, 0x667733],
  green: [0x556622, 0x445522],
  cyan: [0x118888, 0x555555],
  light_blue: [0x44aadd, 0x776688],
  blue: [0x333399, 0x444455],
  purple: [0x7722aa, 0x774455],
  magenta: [0xbb44bb, 0x995566],
  pink: [0xee88aa, 0xaa5555],
};

interface Wood {
  planks: Rgb;
  bark: Rgb;
  stripped: Rgb;
  leaves?: Rgb;
  /** The trunk's names: log / wood, or stem / hyphae in the Nether. */
  trunk?: readonly [string, string];
}

const WOODS: Readonly<Record<string, Wood>> = {
  oak: { planks: 0xaa8855, bark: 0x665533, stripped: 0xaa9955, leaves: 0x447733 },
  spruce: { planks: 0x775533, bark: 0x332211, stripped: 0x775533, leaves: 0x336633 },
  birch: { planks: 0xbbaa77, bark: 0xddddcc, stripped: 0xccaa77, leaves: 0x668844 },
  jungle: { planks: 0x997755, bark: 0x554422, stripped: 0xaa8855, leaves: 0x448822 },
  acacia: { planks: 0xaa5533, bark: 0x666655, stripped: 0xaa5533, leaves: 0x668822 },
  dark_oak: { planks: 0x443311, bark: 0x443322, stripped: 0x443322, leaves: 0x446622 },
  mangrove: { planks: 0x773333, bark: 0x554422, stripped: 0x773333, leaves: 0x558822 },
  cherry: { planks: 0xddbbaa, bark: 0x332233, stripped: 0xdd9999, leaves: 0xeeaacc },
  pale_oak: { planks: 0xdddddd, bark: 0x555544, stripped: 0xeeeeee, leaves: 0x777777 },
  bamboo: { planks: 0xbbaa55, bark: 0x888833, stripped: 0xbbaa55 },
  crimson: { planks: 0x663344, bark: 0x552222, stripped: 0x883355, trunk: ["stem", "hyphae"] },
  warped: { planks: 0x336666, bark: 0x334455, stripped: 0x339999, trunk: ["stem", "hyphae"] },
};

/** Oxidation stages: the metal, and the shade its chiseled / grate / door forms share. */
const COPPER: Readonly<Record<string, Rgb>> = {
  "": 0xbb6655,
  exposed_: 0xaa7766,
  weathered_: 0x669977,
  oxidized_: 0x55aa88,
};

const CORAL: Readonly<Record<string, Rgb>> = {
  tube: 0x3355cc,
  brain: 0xcc5599,
  bubble: 0xaa22aa,
  fire: 0xaa2233,
  horn: 0xddcc44,
};

/** Blocks with a color of their own. Shapes cut from a material are derived below. */
const PLAIN: Readonly<Record<string, Rgb>> = {
  // Stone and ground
  stone: 0x777777,
  smooth_stone: 0x999999,
  cobblestone: 0x777777,
  mossy_cobblestone: 0x667766,
  stone_bricks: 0x777777,
  mossy_stone_bricks: 0x777766,
  cracked_stone_bricks: 0x777777,
  chiseled_stone_bricks: 0x777777,
  granite: 0x996655,
  polished_granite: 0x996655,
  diorite: 0xbbbbbb,
  polished_diorite: 0xbbbbbb,
  andesite: 0x888888,
  polished_andesite: 0x888888,
  tuff: 0x666666,
  polished_tuff: 0x666666,
  tuff_bricks: 0x666666,
  chiseled_tuff: 0x556655,
  chiseled_tuff_bricks: 0x666666,
  deepslate: 0x555555,
  cobbled_deepslate: 0x555555,
  polished_deepslate: 0x444444,
  deepslate_bricks: 0x444444,
  cracked_deepslate_bricks: 0x444444,
  deepslate_tiles: 0x333333,
  cracked_deepslate_tiles: 0x333333,
  chiseled_deepslate: 0x333333,
  reinforced_deepslate: 0x555555,
  bedrock: 0x555555,
  calcite: 0xdddddd,
  dripstone_block: 0x886655,
  pointed_dripstone: 0x886655,
  dirt: 0x886644,
  coarse_dirt: 0x775533,
  rooted_dirt: 0x886644,
  grass_block: 0x886644,
  podzol: 0x775533,
  mycelium: 0x775544,
  dirt_path: 0x887744,
  farmland: 0x886644,
  mud: 0x443344,
  packed_mud: 0x886655,
  mud_bricks: 0x886655,
  muddy_mangrove_roots: 0x443333,
  mangrove_roots: 0x443322,
  clay: 0x99aabb,
  gravel: 0x888888,
  suspicious_gravel: 0x888888,
  sand: 0xddccaa,
  suspicious_sand: 0xddcc99,
  sandstone: 0xddcc99,
  chiseled_sandstone: 0xddcc99,
  cut_sandstone: 0xddcc99,
  smooth_sandstone: 0xddddaa,
  red_sand: 0xbb6622,
  red_sandstone: 0xbb6622,
  chiseled_red_sandstone: 0xbb6622,
  cut_red_sandstone: 0xbb6622,
  smooth_red_sandstone: 0xbb6622,
  moss_block: 0x556633,
  pale_moss_block: 0x667766,
  snow: 0xffffff,
  snow_block: 0xffffff,
  powder_snow: 0xeeffff,
  ice: 0x99bbff,
  packed_ice: 0x88bbff,
  blue_ice: 0x77aaff,
  frosted_ice: 0x88aaff,
  obsidian: 0x111111,
  crying_obsidian: 0x221144,
  magma_block: 0x884422,
  // Ores and mineral blocks
  coal_ore: 0x666666,
  iron_ore: 0x888877,
  copper_ore: 0x777777,
  gold_ore: 0x998866,
  redstone_ore: 0x886666,
  emerald_ore: 0x668877,
  lapis_ore: 0x667788,
  diamond_ore: 0x778888,
  deepslate_coal_ore: 0x444444,
  deepslate_iron_ore: 0x666666,
  deepslate_copper_ore: 0x555555,
  deepslate_gold_ore: 0x776655,
  deepslate_redstone_ore: 0x664444,
  deepslate_emerald_ore: 0x556655,
  deepslate_lapis_ore: 0x555577,
  deepslate_diamond_ore: 0x556666,
  nether_gold_ore: 0x773322,
  nether_quartz_ore: 0x774444,
  ancient_debris: 0x664433,
  coal_block: 0x111111,
  iron_block: 0xdddddd,
  gold_block: 0xeecc44,
  redstone_block: 0xaa1100,
  emerald_block: 0x22cc55,
  lapis_block: 0x224488,
  diamond_block: 0x66eedd,
  netherite_block: 0x444444,
  raw_iron_block: 0xaa8866,
  raw_copper_block: 0x996655,
  raw_gold_block: 0xddaa33,
  amethyst_block: 0x8866bb,
  budding_amethyst: 0x8866bb,
  amethyst_cluster: 0xaa77cc,
  large_amethyst_bud: 0x9977cc,
  medium_amethyst_bud: 0x9977cc,
  small_amethyst_bud: 0x8866bb,
  quartz_block: 0xeedddd,
  quartz_bricks: 0xeedddd,
  quartz_pillar: 0xeeeedd,
  chiseled_quartz_block: 0xeedddd,
  smooth_quartz: 0xeedddd,
  // Building materials
  bricks: 0x996655,
  terracotta: 0x996644,
  prismarine: 0x669999,
  prismarine_bricks: 0x66aa99,
  dark_prismarine: 0x335544,
  sea_lantern: 0xdddddd,
  purpur_block: 0xaa77aa,
  purpur_pillar: 0xaa88aa,
  end_stone: 0xdddd99,
  end_stone_bricks: 0xddddaa,
  resin_block: 0xdd6622,
  resin_bricks: 0xcc5511,
  chiseled_resin_bricks: 0xcc5511,
  resin_clump: 0xdd6622,
  bone_block: 0xddddcc,
  hay_block: 0xaa8811,
  honeycomb_block: 0xdd9922,
  honey_block: 0xffbb33,
  slime_block: 0x77bb55,
  sponge: 0xbbbb44,
  wet_sponge: 0xaabb44,
  glass: 0xccddee,
  tinted_glass: 0x332233,
  bamboo_mosaic: 0xbbaa55,
  bookshelf: 0x776633,
  chiseled_bookshelf: 0x997744,
  petrified_oak_slab: 0xaa8855,
  // The Nether
  netherrack: 0x662222,
  crimson_nylium: 0x662222,
  warped_nylium: 0x444444,
  nether_wart_block: 0x770000,
  warped_wart_block: 0x117777,
  nether_bricks: 0x331122,
  cracked_nether_bricks: 0x221111,
  chiseled_nether_bricks: 0x331122,
  red_nether_bricks: 0x440011,
  soul_sand: 0x554433,
  soul_soil: 0x443333,
  basalt: 0x444455,
  polished_basalt: 0x555555,
  smooth_basalt: 0x444455,
  blackstone: 0x332222,
  gilded_blackstone: 0x333322,
  polished_blackstone: 0x333333,
  polished_blackstone_bricks: 0x333333,
  cracked_polished_blackstone_bricks: 0x332233,
  chiseled_polished_blackstone: 0x333333,
  glowstone: 0xeecc77,
  shroomlight: 0xee9944,
  // Sculk and froglights
  sculk: 0x112222,
  sculk_vein: 0x113333,
  sculk_catalyst: 0x112233,
  sculk_sensor: 0x114455,
  calibrated_sculk_sensor: 0x225566,
  sculk_shrieker: 0xccccaa,
  ochre_froglight: 0xffeecc,
  verdant_froglight: 0xddeedd,
  pearlescent_froglight: 0xeeeeee,
  // Liquids, fire and portals
  water: 0x4477dd,
  bubble_column: 0x4477dd,
  lava: 0xdd6622,
  fire: 0xee9933,
  soul_fire: 0x33ccdd,
  nether_portal: 0x6611cc,
  end_portal: 0x111122,
  end_gateway: 0x111122,
  // Light sources
  torch: 0xffcc55,
  wall_torch: 0xffcc55,
  soul_torch: 0x66dddd,
  soul_wall_torch: 0x66dddd,
  copper_torch: 0x99dd88,
  copper_wall_torch: 0x99dd88,
  redstone_torch: 0xcc3322,
  redstone_wall_torch: 0xcc3322,
  lantern: 0xeeaa55,
  soul_lantern: 0x77ccdd,
  end_rod: 0xeeeedd,
  campfire: 0xcc8833,
  soul_campfire: 0x55aaaa,
  jack_o_lantern: 0xdd9933,
  redstone_lamp: 0x663322,
  beacon: 0x77dddd,
  candle: 0xeecc99,
  candle_cake: 0xeeddcc,
  sea_pickle: 0x556622,
  // Plants and fungi
  short_grass: 0x779944,
  tall_grass: 0x779944,
  fern: 0x669944,
  large_fern: 0x669944,
  bush: 0x669944,
  firefly_bush: 0x668844,
  short_dry_grass: 0xccaa66,
  tall_dry_grass: 0xccaa66,
  dead_bush: 0x665522,
  leaf_litter: 0x885533,
  dandelion: 0xeecc33,
  poppy: 0xcc3322,
  blue_orchid: 0x33aadd,
  allium: 0xaa77dd,
  azure_bluet: 0xdddddd,
  red_tulip: 0xbb3322,
  orange_tulip: 0xdd7722,
  white_tulip: 0xddeedd,
  pink_tulip: 0xddaacc,
  oxeye_daisy: 0xeeeedd,
  cornflower: 0x4466dd,
  lily_of_the_valley: 0xddeedd,
  wither_rose: 0x223322,
  torchflower: 0xee8833,
  torchflower_crop: 0x669966,
  pitcher_plant: 0x7799bb,
  pitcher_crop: 0x889955,
  sunflower: 0xeebb33,
  lilac: 0xbb88bb,
  rose_bush: 0xaa3333,
  peony: 0xddaadd,
  open_eyeblossom: 0xee8844,
  closed_eyeblossom: 0x776677,
  cactus_flower: 0xdd7799,
  spore_blossom: 0xdd6699,
  pink_petals: 0xeeaadd,
  wildflowers: 0xeedd66,
  azalea: 0x667733,
  flowering_azalea: 0x887755,
  azalea_leaves: 0x557733,
  flowering_azalea_leaves: 0x667744,
  vine: 0x447722,
  lily_pad: 0x227733,
  moss_carpet: 0x556633,
  pale_moss_carpet: 0x667766,
  pale_hanging_moss: 0x667766,
  hanging_roots: 0x997755,
  glow_lichen: 0x778877,
  kelp: 0x558833,
  kelp_plant: 0x558833,
  dried_kelp_block: 0x333322,
  seagrass: 0x337700,
  tall_seagrass: 0x338811,
  sugar_cane: 0x99bb66,
  bamboo: 0x558822,
  bamboo_sapling: 0x557722,
  cactus: 0x557733,
  chorus_plant: 0x663366,
  chorus_flower: 0x997799,
  crimson_fungus: 0x883322,
  crimson_roots: 0x770022,
  warped_fungus: 0x446655,
  warped_roots: 0x118877,
  nether_sprouts: 0x119988,
  nether_wart: 0x772222,
  weeping_vines: 0x660000,
  weeping_vines_plant: 0x881111,
  twisting_vines: 0x118877,
  twisting_vines_plant: 0x118877,
  cave_vines: 0x556622,
  cave_vines_plant: 0x556622,
  small_dripleaf: 0x667733,
  big_dripleaf: 0x778833,
  big_dripleaf_stem: 0x557722,
  brown_mushroom: 0x997755,
  red_mushroom: 0xdd4444,
  brown_mushroom_block: 0x997755,
  red_mushroom_block: 0xcc3333,
  mushroom_stem: 0xccccbb,
  pumpkin: 0xcc7711,
  carved_pumpkin: 0xcc7711,
  melon: 0x778822,
  pumpkin_stem: 0x999944,
  melon_stem: 0x999944,
  attached_pumpkin_stem: 0x998844,
  attached_melon_stem: 0x998844,
  wheat: 0xbbaa44,
  carrots: 0x558822,
  potatoes: 0x558833,
  beetroots: 0x557733,
  cocoa: 0x885533,
  sweet_berry_bush: 0x336644,
  mangrove_propagule: 0x669955,
  frogspawn: 0x665555,
  cobweb: 0xddeeee,
  // Furniture, workstations and redstone
  crafting_table: 0x886644,
  furnace: 0x666666,
  blast_furnace: 0x555555,
  smoker: 0x665544,
  loom: 0x997755,
  cartography_table: 0x554433,
  fletching_table: 0xbbaa77,
  smithing_table: 0x333333,
  stonecutter: 0x777777,
  grindstone: 0x888888,
  lectern: 0xaa8855,
  composter: 0x774422,
  barrel: 0x886644,
  chest: 0xaa7733,
  trapped_chest: 0xaa7733,
  ender_chest: 0x334444,
  enchanting_table: 0x443344,
  brewing_stand: 0x776655,
  anvil: 0x444444,
  chipped_anvil: 0x444444,
  damaged_anvil: 0x444444,
  bell: 0xeecc44,
  jukebox: 0x554422,
  note_block: 0x553322,
  lodestone: 0x999999,
  respawn_anchor: 0x332255,
  conduit: 0x998877,
  scaffolding: 0xaa9955,
  ladder: 0x776633,
  cauldron: 0x444444,
  water_cauldron: 0x445577,
  lava_cauldron: 0x885522,
  powder_snow_cauldron: 0x888888,
  flower_pot: 0x774433,
  decorated_pot: 0x884433,
  cake: 0xeeeedd,
  heavy_core: 0x555566,
  creaking_heart: 0x554444,
  dried_ghast: 0xbbaa99,
  beehive: 0x998855,
  bee_nest: 0xcc9955,
  shulker_box: 0x886688,
  spawner: 0x223344,
  trial_spawner: 0x334455,
  vault: 0x334455,
  dispenser: 0x777777,
  dropper: 0x777777,
  crafter: 0x776666,
  observer: 0x666666,
  piston: 0x666666,
  sticky_piston: 0x666666,
  piston_head: 0x998855,
  moving_piston: 0x998855,
  hopper: 0x444444,
  target: 0xddaa99,
  tnt: 0xbb4433,
  daylight_detector: 0x887766,
  lightning_rod: 0xcc7755,
  redstone_wire: 0xaa1100,
  repeater: 0x999999,
  comparator: 0xaa9999,
  lever: 0x775544,
  tripwire: 0x888888,
  tripwire_hook: 0x887766,
  rail: 0x777755,
  powered_rail: 0x886644,
  detector_rail: 0x776655,
  activator_rail: 0x775544,
  iron_bars: 0x888888,
  iron_chain: 0x333344,
  iron_door: 0xbbbbbb,
  iron_trapdoor: 0xcccccc,
  stone_button: 0x777777,
  stone_pressure_plate: 0x777777,
  light_weighted_pressure_plate: 0xeecc44,
  heavy_weighted_pressure_plate: 0xdddddd,
  end_portal_frame: 0x557766,
  turtle_egg: 0xddddbb,
  sniffer_egg: 0x885544,
  dragon_egg: 0x111111,
  // Heads
  skeleton_skull: 0xcccccc,
  wither_skeleton_skull: 0x333333,
  zombie_head: 0x557744,
  creeper_head: 0x559944,
  player_head: 0xaa8866,
  dragon_head: 0x222222,
  piglin_head: 0xddaa77,
  // Operator blocks
  command_block: 0xbb8877,
  chain_command_block: 0x88aa99,
  repeating_command_block: 0x8877aa,
  structure_block: 0x554455,
  jigsaw: 0x554455,
  test_block: 0x777788,
  test_instance_block: 0x667788,
  barrier: 0xdd3333,
  light: 0xeedd88,
  structure_void: 0x5599aa,
};

/** Tops (and bottoms) that differ from the side enough to matter. */
const ENDS: Readonly<Record<string, readonly [top: Rgb, bottom: Rgb]>> = {
  grass_block: [0x77aa44, 0x886644],
  podzol: [0x554411, 0x886644],
  mycelium: [0x776666, 0x886644],
  dirt_path: [0x997744, 0x886644],
  farmland: [0x553322, 0x886644],
  crimson_nylium: [0x882222, 0x662222],
  warped_nylium: [0x337766, 0x662222],
  cactus: [0x558833, 0xaabb77],
  melon: [0x779922, 0x779922],
  tnt: [0x884433, 0xaa4433],
  bookshelf: [0xaa8855, 0xaa8855],
  crafting_table: [0x774433, 0xaa8855],
  furnace: [0x666666, 0x666666],
  cake: [0xffeeee, 0x996633],
  hay_block: [0xaa8811, 0xaa8811],
  basalt: [0x555555, 0x555555],
  bone_block: [0xccccbb, 0xccccbb],
  ancient_debris: [0x664433, 0x664433],
  enchanting_table: [0x884444, 0x111111],
  respawn_anchor: [0x441199, 0x221144],
  sculk_catalyst: [0x112222, 0x556655],
  piston: [0x998855, 0x666666],
  sticky_piston: [0x779955, 0x666666],
  scaffolding: [0xaa8844, 0xaa8844],
  sandstone: [0xddddaa, 0xddcc99],
  red_sandstone: [0xbb6622, 0xbb6622],
};

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  const at = (shift: number): number =>
    Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t) << shift;
  return at(16) | at(8) | at(0);
}

function buildTable(): Map<string, BlockColor> {
  const table = new Map<string, BlockColor>();
  const add = (name: string, side: Rgb, top: Rgb = side, bottom: Rgb = top): void => {
    table.set(name, { side, top, bottom });
  };
  for (const [name, color] of Object.entries(PLAIN)) {
    const ends = ENDS[name];
    if (ends === undefined) add(name, color);
    else add(name, color, ends[0], ends[1]);
  }

  // The parts cut from a full block take that block's colors.
  const cut = (base: string, stem: string, ...parts: string[]): void => {
    const color = table.get(base);
    if (color === undefined) throw new Error(`preview colors: no base color for "${base}"`);
    for (const part of parts) add(`${stem}_${part}`, color.side, color.top, color.bottom);
  };

  for (const [name, wood] of Object.entries(WOODS)) {
    const [log, bark] = name === "bamboo" ? ["block", null] : (wood.trunk ?? ["log", "wood"]);
    add(`${name}_planks`, wood.planks);
    add(`${name}_${log}`, wood.bark, mix(wood.stripped, wood.bark, 0.25));
    add(`stripped_${name}_${log}`, wood.stripped);
    if (bark !== null) {
      add(`${name}_${bark}`, wood.bark);
      add(`stripped_${name}_${bark}`, wood.stripped);
    }
    if (wood.leaves !== undefined) add(`${name}_leaves`, wood.leaves);
    if (wood.leaves !== undefined && name !== "mangrove") add(`${name}_sapling`, wood.leaves);
    cut(`${name}_planks`, name, "slab", "stairs", "fence", "fence_gate", "button");
    cut(`${name}_planks`, name, "pressure_plate", "door", "trapdoor", "shelf");
    cut(`${name}_planks`, name, "sign", "wall_sign", "hanging_sign", "wall_hanging_sign");
  }
  cut("bamboo_mosaic", "bamboo_mosaic", "slab", "stairs");

  for (const [dye, [color, terracotta]] of Object.entries(DYES)) {
    add(`${dye}_wool`, color);
    add(`${dye}_carpet`, color);
    add(`${dye}_bed`, color);
    add(`${dye}_banner`, color);
    add(`${dye}_wall_banner`, color);
    add(`${dye}_candle`, color);
    add(`${dye}_candle_cake`, 0xeeddcc);
    add(`${dye}_shulker_box`, color);
    add(`${dye}_stained_glass`, color);
    add(`${dye}_stained_glass_pane`, color);
    add(`${dye}_concrete`, mix(color, 0x111111, 0.12));
    add(`${dye}_concrete_powder`, mix(color, 0xffffff, 0.12));
    add(`${dye}_terracotta`, terracotta);
    add(`${dye}_glazed_terracotta`, mix(color, 0xeeeedd, 0.2));
  }
  add("glass_pane", PLAIN["glass"] as Rgb);

  for (const [stage, metal] of Object.entries(COPPER)) {
    for (const wax of ["", "waxed_"]) {
      const stem = `${wax}${stage}`;
      add(stage === "" ? `${wax}copper_block` : `${stem}copper`, metal);
      add(`${stem}cut_copper`, mix(metal, 0x000000, 0.03));
      cut(`${stem}cut_copper`, `${stem}cut_copper`, "slab", "stairs");
      add(`${stem}chiseled_copper`, mix(metal, 0x000000, 0.06));
      for (const part of ["grate", "door", "trapdoor", "bars", "chain", "chest"]) {
        add(`${stem}copper_${part}`, metal);
      }
      add(`${stem}copper_golem_statue`, metal);
      add(`${stem}copper_bulb`, mix(metal, 0x442211, 0.25));
      add(`${stem}copper_lantern`, mix(metal, 0xffdd99, 0.45));
      add(`${stem}lightning_rod`, metal);
    }
  }

  for (const [name, color] of Object.entries(CORAL)) {
    for (const part of ["", "_block", "_fan", "_wall_fan"]) {
      add(`${name}_coral${part}`, color);
      add(`dead_${name}_coral${part}`, 0x887777);
    }
  }

  // Stone-like materials: which parts exist follows the game.
  const stones: readonly (readonly [base: string, stem: string, parts: string])[] = [
    ["stone", "stone", "slab stairs"],
    ["smooth_stone", "smooth_stone", "slab"],
    ["cobblestone", "cobblestone", "slab stairs wall"],
    ["mossy_cobblestone", "mossy_cobblestone", "slab stairs wall"],
    ["stone_bricks", "stone_brick", "slab stairs wall"],
    ["mossy_stone_bricks", "mossy_stone_brick", "slab stairs wall"],
    ["granite", "granite", "slab stairs wall"],
    ["polished_granite", "polished_granite", "slab stairs"],
    ["diorite", "diorite", "slab stairs wall"],
    ["polished_diorite", "polished_diorite", "slab stairs"],
    ["andesite", "andesite", "slab stairs wall"],
    ["polished_andesite", "polished_andesite", "slab stairs"],
    ["tuff", "tuff", "slab stairs wall"],
    ["polished_tuff", "polished_tuff", "slab stairs wall"],
    ["tuff_bricks", "tuff_brick", "slab stairs wall"],
    ["cobbled_deepslate", "cobbled_deepslate", "slab stairs wall"],
    ["polished_deepslate", "polished_deepslate", "slab stairs wall"],
    ["deepslate_bricks", "deepslate_brick", "slab stairs wall"],
    ["deepslate_tiles", "deepslate_tile", "slab stairs wall"],
    ["bricks", "brick", "slab stairs wall"],
    ["mud_bricks", "mud_brick", "slab stairs wall"],
    ["resin_bricks", "resin_brick", "slab stairs wall"],
    ["sandstone", "sandstone", "slab stairs wall"],
    ["smooth_sandstone", "smooth_sandstone", "slab stairs"],
    ["cut_sandstone", "cut_sandstone", "slab"],
    ["red_sandstone", "red_sandstone", "slab stairs wall"],
    ["smooth_red_sandstone", "smooth_red_sandstone", "slab stairs"],
    ["cut_red_sandstone", "cut_red_sandstone", "slab"],
    ["prismarine", "prismarine", "slab stairs wall"],
    ["prismarine_bricks", "prismarine_brick", "slab stairs"],
    ["dark_prismarine", "dark_prismarine", "slab stairs"],
    ["nether_bricks", "nether_brick", "slab stairs wall fence"],
    ["red_nether_bricks", "red_nether_brick", "slab stairs wall"],
    ["blackstone", "blackstone", "slab stairs wall"],
    ["polished_blackstone", "polished_blackstone", "slab stairs wall button pressure_plate"],
    ["polished_blackstone_bricks", "polished_blackstone_brick", "slab stairs wall"],
    ["end_stone_bricks", "end_stone_brick", "slab stairs wall"],
    ["purpur_block", "purpur", "slab stairs"],
    ["quartz_block", "quartz", "slab stairs"],
    ["smooth_quartz", "smooth_quartz", "slab stairs"],
  ];
  for (const [base, stem, parts] of stones) cut(base, stem, ...parts.split(" "));

  for (const name of [
    "stone",
    "cobblestone",
    "stone_bricks",
    "mossy_stone_bricks",
    "cracked_stone_bricks",
    "chiseled_stone_bricks",
    "deepslate",
  ]) {
    add(`infested_${name}`, PLAIN[name] as Rgb);
  }
  for (const name of ["skeleton_skull", "wither_skeleton_skull"]) {
    add(name.replace("_skull", "_wall_skull"), PLAIN[name] as Rgb);
  }
  for (const name of ["zombie", "creeper", "player", "dragon", "piglin"]) {
    add(`${name}_wall_head`, PLAIN[`${name}_head`] as Rgb);
  }
  const potted =
    "allium azure_bluet bamboo blue_orchid brown_mushroom cactus closed_eyeblossom cornflower " +
    "crimson_fungus crimson_roots dandelion dead_bush fern lily_of_the_valley " +
    "mangrove_propagule open_eyeblossom orange_tulip oxeye_daisy pink_tulip poppy red_mushroom " +
    "red_tulip torchflower warped_fungus warped_roots white_tulip wither_rose";
  for (const name of potted.split(" ")) add(`potted_${name}`, PLAIN[name] as Rgb);
  for (const [name, wood] of Object.entries(WOODS)) {
    if (table.has(`${name}_sapling`) && wood.leaves !== undefined) {
      add(`potted_${name}_sapling`, wood.leaves);
    }
  }
  add("potted_azalea_bush", PLAIN["azalea"] as Rgb);
  add("potted_flowering_azalea_bush", PLAIN["flowering_azalea"] as Rgb);

  for (const air of ["air", "cave_air", "void_air"]) add(air, 0);
  return table;
}

const TABLE = buildTable();

/** The colors of a block type (lowercase, underscores), or null when 1.21.11 has no such block. */
export function blockColor(name: string): BlockColor | null {
  return TABLE.get(name) ?? null;
}

/** Every block type the table knows. */
export function knownBlockNames(): string[] {
  return [...TABLE.keys()];
}
