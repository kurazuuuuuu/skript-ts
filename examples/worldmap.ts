import {
  location,
  blockLine,
  cuboid,
  cylinder,
  item,
  mixFill,
  sphere,
  uniformFill,
} from "../src/index.js";
import { defineWorld } from "../src/addons/world/index.js";

// A world as code (engine-only): the finished state of a small
// lookout tower. This is not a script — the build skips it, and
// `skript-ts world` turns it into migrations:
//
//   skript-ts world make "基準" --file examples/worldmap.ts
//   skript-ts world up --server-dir server --file examples/worldmap.ts
//
// Change the drawing, `make` again, and only the difference is
// applied. Shapes and fills are the ones paint() takes; positions
// are fixed numbers, and block names may carry states. Cells that
// nothing draws are never touched.

const X = 1000;
const Y = -60; // the first layer above a flat world's grass
const Z = 1000;

export default defineWorld({
  world: "world",
  draw(canvas) {
    // Paving, in a reproducible mix.
    canvas.paint(
      cuboid(location(X - 8, Y - 1, Z - 8), location(X + 8, Y - 1, Z + 8)),
      mixFill(
        [
          [item("stone bricks"), 3],
          [item("cracked stone bricks"), 1],
          [item("mossy stone bricks"), 1],
        ],
        1,
      ),
    );

    // The tower: a solid cylinder, hollowed out with air.
    canvas.paint(cylinder(location(X, Y, Z), 4, 12), uniformFill(item("stone bricks")));
    canvas.paint(cylinder(location(X, Y, Z), 3, 12), "air");
    canvas.paint(sphere(location(X, Y + 12, Z), 4), "red_terracotta", { replace: "air" });

    // Blocks with a direction are written with their state.
    canvas.set(X, Y, Z + 4, "oak_door[facing=north,half=lower]");
    canvas.set(X, Y + 1, Z + 4, "oak_door[facing=north,half=upper]");
    for (let i = 0; i < 12; i++) canvas.set(X, Y + i, Z - 3, "ladder[facing=south]");
    canvas.paint(
      blockLine(location(X - 1, Y, Z + 5), location(X + 1, Y, Z + 5)),
      "stone_brick_stairs[facing=north]",
    );
  },
  checks: [
    // Runs before `make` writes anything; a returned text is a failure.
    (canvas) =>
      canvas.get(X, Y, Z) === "air" ? [] : ["塔の中に立てません（床の上がふさがっています）"],
  ],
});
