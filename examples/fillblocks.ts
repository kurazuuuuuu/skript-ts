import type { LocationExpr, NumArg, Script, Stmt } from "../src/index.js";
import {
  asNum,
  chunkLoaded,
  command,
  fillBlocks,
  fmt,
  ifElse,
  item,
  lastFillCount,
  location,
  loopRange,
  loopValue,
  player,
  script,
  send,
  wait,
} from "../src/index.js";

// Filling boxes in one step (engine-only; the build emits only
// fillblocks.ir.json). A tower is built and taken away around the
// behavior suite's bot, which stands at 1200, -60, 1200.

const LOW = location(1204, -60, 1200);
const HIGH = location(1207, -41, 1203);
const FAR = location(9200, -60, 1200);

/** The last loaded blocks before a chunk that is not loaded. */
const EDGE = location(9647, -60, 1208);
const BEYOND = location(9648, -60, 1208);

const report = send(player(), fmt("fillblocks: ", lastFillCount()));
const isLoaded = (at: LocationExpr): Stmt =>
  ifElse(
    chunkLoaded(at),
    [send(player(), "fillblocks: loaded")],
    [send(player(), "fillblocks: still not loaded")],
  );

/** The two corners of one layer of the tower. */
const layer = (y: NumArg): [LocationExpr, LocationExpr] => [
  location(1204, y, 1200),
  location(1207, y, 1203),
];

export const fillBlocksScript: Script = script(
  command("fbbuild", null, [fillBlocks(LOW, HIGH, item("stone"), { physics: false }), report]),

  // Any two corners will do, and the blocks around it react.
  command("fbclear", null, [fillBlocks(HIGH, LOW, item("air")), report]),
  command("fbvanish", null, [fillBlocks(LOW, HIGH, item("air"), { physics: false }), report]),

  // From the top down, one layer a tick.
  command("fbcollapse", null, [
    loopRange(-41, -60, [
      fillBlocks(...layer(asNum(loopValue())), item("air"), { physics: false }),
      wait(1, "ticks"),
    ]),
    report,
  ]),

  command("fbstairs", null, [
    fillBlocks(location(1204, -60, 1206), location(1207, -60, 1206), item("oak stairs")),
    report,
  ]),

  // Fences stay joined when they are written again.
  command("fbfence", null, [
    fillBlocks(location(1204, -60, 1208), location(1207, -60, 1208), item("oak fence")),
    report,
  ]),
  command("fbpost", null, [
    fillBlocks(location(1205, -60, 1208), location(1205, -60, 1208), item("oak fence")),
    report,
  ]),

  command("fbwall", null, [
    fillBlocks(location(1204, -58, 1208), location(1207, -58, 1208), item("cobblestone wall")),
    report,
  ]),
  command("fbwire", null, [
    fillBlocks(location(1204, -60, 1204), location(1207, -60, 1204), item("redstone wire")),
    report,
  ]),

  // Nothing changes: too many blocks, a chunk that is not loaded, no block.
  command("fbbig", null, [
    fillBlocks(location(1150, 0, 1150), location(1250, 9, 1250), item("stone"), { physics: false }),
    report,
  ]),
  command("fbbigreact", null, [
    fillBlocks(location(1200, 0, 1200), location(1232, 31, 1231), item("stone")),
    report,
  ]),
  command("fbfar", null, [fillBlocks(FAR, FAR, item("stone")), report, isLoaded(FAR)]),
  command("fbedge", null, [
    isLoaded(EDGE),
    fillBlocks(EDGE, EDGE, item("stone")),
    report,
    fillBlocks(EDGE, EDGE, item("stone"), { physics: false }),
    report,
    isLoaded(BEYOND),
  ]),
  command("fbbeyond", null, [
    fillBlocks(location(3e9, -60, 0), location(3e9, -60, 0), item("stone")),
    report,
    fillBlocks(location(0, -60, -3e9), location(0, -60, -3e9), item("stone"), { physics: false }),
    report,
  ]),
  command("fbitem", null, [fillBlocks(LOW, HIGH, item("diamond")), report]),

  // Only the part inside the build height counts: the layers -64 to -61.
  command("fbdeep", null, [
    fillBlocks(location(1210, -200, 1200), location(1210, -61, 1200), item("glass")),
    report,
  ]),
);
