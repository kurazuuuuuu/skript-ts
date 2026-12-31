import { createHash } from "node:crypto";
import {
  blockAt,
  blockLine,
  callStmt,
  command,
  cuboid,
  cylinder,
  defineFunction,
  executeConsoleCommand,
  item,
  localVar,
  location,
  locationOf,
  loopTimes,
  loopValue,
  mixFill,
  noiseFill,
  num,
  offsetLocation,
  paint,
  param,
  relativeBlock,
  script,
  set,
  setBlockAt,
  sphere,
  str,
  uniformFill,
} from "../src/index.js";
import type { Script, Stmt } from "../src/index.js";
import { evaluate } from "../src/preview/evaluate.js";

// A build that was once run on a real server; preview.test.ts compares
// the preview with what the server had placed
// (fixtures/preview-server.json). preview-record.ts explains how to
// record it again.

const at = location;
const run = (text: string): Stmt => executeConsoleCommand(str(text));
const wall = item("cobblestone wall");

const shapes = command("pvshapes", null, [
  paint(
    cuboid(at(-30, 64, -30), at(-2, 64, -2)),
    mixFill(
      [
        [item("cobblestone"), 5],
        [item("gravel"), 3],
        [item("mossy cobblestone"), 1],
      ],
      7,
    ),
  ),
  paint(
    cuboid(at(-30, 65, -30), at(-10, 70, -10)),
    noiseFill(item("dirt"), item("coarse dirt"), { scale: 3, amount: 0.4, seed: 11 }),
  ),
  paint(
    cuboid(at(-9.5, 65, -9.5), at(-3.2, 66.9, -3.7)),
    noiseFill(item("stone"), item("andesite")),
  ),
  paint(sphere(at(8.5, 72.5, 8.5), 6), uniformFill(item("white wool"))),
  paint(sphere(at(8, 72, 8), 3.7), uniformFill(item("red wool")), { replace: item("white wool") }),
  paint(sphere(at(-20, 90, 10), 0), uniformFill(item("gold block"))),
  paint(
    cylinder(at(25, 65, 25), 5, 7),
    mixFill(
      [
        [item("bricks"), 1],
        [item("stone bricks"), 1],
      ],
      12345,
    ),
  ),
  paint(cylinder(at(25.9, 66, -10.1), 2.5, 3.6), uniformFill(item("oak planks"))),
  paint(blockLine(at(-20, 80, 0), at(15, 95, 22)), uniformFill(item("lapis block"))),
  paint(blockLine(at(-20, 80, 0), at(-31, 82, 5)), uniformFill(item("iron block"))),
  paint(cuboid(at(8, 78, 8), at(8, 66, 8)), uniformFill(item("air"))),
  loopTimes(6, [
    setBlockAt(
      offsetLocation(at(-30.5, 100, 30.5), loopValue(), loopValue(), num(0)),
      item("emerald block"),
    ),
  ]),
  callStmt("pvpillar", at(0, 100, 0), num(4)),
  setBlockAt(at(0.99, 110.99, -0.01), item("diamond block")),
  set(localVar("b"), blockAt(at(0, 110, -1))),
  setBlockAt(locationOf(relativeBlock(localVar("b"), "above")), item("coal block")),
  // The server keeps this one back until the command's body has ended.
  run("setblock 3 100 0 gold_block"),
  setBlockAt(at(3, 100, 0), item("stone")),
]);

const pillar = defineFunction("pvpillar", [param("base", "location"), param("n", "number")], null, [
  loopTimes(localVar("n"), [
    setBlockAt(offsetLocation(localVar("base"), num(0), loopValue(), num(0)), item("quartz block")),
  ]),
]);

const commands = command("pvcommands", null, [
  run("fill 40 64 0 46 70 6 minecraft:red_concrete hollow"),
  run("fill 40 64 10 46 70 16 blue_concrete outline"),
  run("fill 41 65 11 45 69 15 glass keep"),
  run("fill 40 64 20 46 66 26 stone"),
  run("fill 40 65 20 46 65 26 dirt replace stone"),
  run("fill 42 64 22 43 66 23 gold_block destroy"),
  run("setblock 50 64 0 oak_stairs[facing=east,half=top]"),
  run("setblock 50 64 0 stone keep"),
  run("setblock 50 65 0 oak_slab[type=double]"),
  run("setblock 50 64 25 oak_log[axis=x]"),
  run("fill 60 64 0 90 95 40 stone"), // too many blocks
  run("setblock 60 64 0 not_a_block"),
]);

const ABOVE = [
  "torch",
  "stone_pressure_plate",
  "oak_fence",
  "oak_slab",
  "oak_slab[type=top]",
  "stone",
  "glass_pane",
  "oak_sign",
  "white_banner",
  "end_rod",
  "white_carpet",
  "oak_stairs",
  "lantern",
  "hopper",
  "cobblestone_wall",
];

const BESIDE = [
  ...["north", "east", "south", "west"].map((facing) => `oak_stairs[facing=${facing}]`),
  "oak_fence_gate[facing=north]",
  "oak_fence_gate[facing=east]",
  "oak_leaves",
  "melon",
  "pumpkin",
  "carved_pumpkin",
  "glass",
  "white_shulker_box",
  "barrier",
  "oak_slab",
  "oak_slab[type=double]",
  "chest",
  "farmland",
  "dirt_path",
  "nether_brick_fence",
  "birch_fence",
  "cobblestone_wall",
  "iron_bars",
  "glowstone",
  "ice",
  "soul_sand",
  "mud",
  "snow_block",
  "tnt",
  "piston",
  "bookshelf",
  "spawner",
  "beacon",
  "composter",
  "slime_block",
  "honey_block",
  "sea_lantern",
  "copper_bars",
  "copper_grate",
  "enchanting_table",
  "lectern",
  "end_portal_frame",
  "hay_block",
  "jukebox",
  "crafter",
];

const joins = command("pvjoins", null, [
  // Straight walls and crossings under different blocks.
  ...ABOVE.flatMap((block, i) => {
    const x = -30 + i * 5;
    return [
      run(`fill ${x} 130 0 ${x + 2} 130 0 cobblestone_wall`),
      run(`setblock ${x + 1} 131 0 ${block}`),
      run(`fill ${x} 130 6 ${x + 2} 130 6 cobblestone_wall`),
      run(`setblock ${x + 1} 130 5 cobblestone_wall`),
      run(`setblock ${x + 1} 130 7 cobblestone_wall`),
      run(`setblock ${x + 1} 131 6 ${block}`),
    ];
  }),
  run("fill 52 130 5 54 132 7 cobblestone_wall"),
  // What a fence, a pane and a wall connect to.
  ...["oak_fence", "glass_pane", "cobblestone_wall"].flatMap((post, k) =>
    BESIDE.flatMap((block, i) => {
      const x = -30 + (i % 24) * 4;
      const z = 12 + k * 10 + Math.floor(i / 24) * 4;
      return [run(`setblock ${x + 1} 130 ${z} ${block}`), run(`setblock ${x} 130 ${z} ${post}`)];
    }),
  ),
  // Lone posts, and rows that one block at the end joins up.
  paint(cuboid(at(-10, 130, -28), at(0, 130, -28)), uniformFill(wall)),
  paint(cuboid(at(-30, 130, -20), at(-20, 130, -20)), uniformFill(item("oak fence"))),
  setBlockAt(at(-19, 130, -20), item("oak fence")),
  paint(cuboid(at(-30, 130, -24), at(-20, 132, -24)), uniformFill(wall)),
  run("setblock -19 131 -24 stone"),
  run("fill -10 130 -24 0 132 -24 cobblestone_wall strict"),
  setBlockAt(at(1, 130, -24), item("stone")),
  run("fill -10 130 -20 0 130 -20 oak_fence"),
  run("setblock -5 130 -20 air"),
  run("setblock -8 130 -20 stone destroy"),
]);

export const previewBuild: Script = script(shapes, pillar, commands, joins);

/** The part of the test world the build stays inside. */
export const BUILD_AREA = { min: [-32, 60, -32], max: [95, 159, 47] } as const;

/** States worth comparing, with the value a script leaves out by default. */
const COMPARED: readonly (readonly [RegExp, Readonly<Record<string, string>>])[] = [
  [/_wall$/, { north: "none", east: "none", south: "none", west: "none", up: "true" }],
  [/_fence$|glass_pane$|_bars$/, { north: "false", east: "false", south: "false", west: "false" }],
  [/_stairs$/, { facing: "north", half: "bottom" }],
  [/_fence_gate$/, { facing: "north" }],
  [/_slab$/, { type: "bottom" }],
  [/_log$/, { axis: "y" }],
];

/** One block as a line of text, the same for a preview and a saved world. */
export function blockLineOf(
  at: readonly [number, number, number],
  name: string,
  props: Readonly<Record<string, string>>,
): string {
  const defaults = COMPARED.find(([pattern]) => pattern.test(name))?.[1] ?? {};
  const states = Object.entries(defaults).map(([key, value]) => `${key}=${props[key] ?? value}`);
  return `${at.join(",")} ${name}[${states.join()}]`;
}

/** Count and hash per block name, small enough to commit. */
export function digest(
  lines: readonly string[],
): Record<string, { count: number; sha256: string }> {
  const byName = new Map<string, string[]>();
  for (const line of [...lines].sort()) {
    const name = /^\S+ ([a-z0-9_]+)/.exec(line)?.[1] ?? "";
    byName.set(name, [...(byName.get(name) ?? []), line]);
  }
  return Object.fromEntries(
    [...byName]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([name, list]) => [
        name,
        {
          count: list.length,
          sha256: createHash("sha256").update(list.join("\n")).digest("hex"),
        },
      ]),
  );
}

/** What the preview places for this build. */
export function previewedLines(): string[] {
  const { worlds } = evaluate([{ name: "preview-build.ts", script: previewBuild }]);
  const map = worlds.get("world");
  const out: string[] = [];
  for (const { cx, cy, cz, data } of map?.sections() ?? []) {
    data.forEach((id, i) => {
      const state = map?.palette.states[id];
      if (state === undefined || state.name === "air") return;
      const position = [cx * 16 + (i & 15), cy * 16 + (i >> 8), cz * 16 + ((i >> 4) & 15)] as const;
      out.push(blockLineOf(position, state.name, state.props));
    });
  }
  return out;
}
