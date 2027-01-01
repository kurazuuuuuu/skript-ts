import type { LocationExpr, Script, Stmt } from "../src/index.js";
import {
  blockDataOf,
  chunkLoaded,
  command,
  fmt,
  ifElse,
  isSet,
  localVar,
  location,
  loopRange,
  player,
  script,
  send,
  set,
  setBlockData,
  world,
} from "../src/index.js";

// Reading and writing a block's state as text (engine-only; the
// build emits only blockstate.ir.json). A platform stands around
// the behavior suite's bot, which is teleported to 3400.5 -60
// 3400.5, and every command below reports what blockDataOf reads
// back at its place, as "blockstate: ...".

const LOG = location(3404, -59, 3400);
const SRC = location(3406, -59, 3400);
const DST = location(3408, -59, 3400);
const TORCH = location(3412, -58, 3400);
const TORCH_OK = location(3414, -60, 3400);
const FENCE_LEFT = location(3416, -60, 3402);
const FENCE_MID = location(3417, -60, 3402);
const FENCE_RIGHT = location(3418, -60, 3402);
const FENCE_SRC = location(3420, -60, 3402);
const DOOR = location(3422, -60, 3404);
const DOOR_TOP = location(3422, -59, 3404);
const BED = location(3418, -60, 3406);
const BED_HEAD = location(3419, -60, 3406);
const NOWORLD = location(3404, -59, 3400, world("nowhere"));
const FAR = location(9200, -60, 3400);
const FAR_PUT = location(9312, -60, 3400);

/** What is at a place, as one "blockstate: ..." line ("none" when it has no value). */
const report = (at: LocationExpr, label?: string): Stmt =>
  ifElse(
    isSet(blockDataOf(at)),
    [
      send(
        player(),
        label === undefined
          ? fmt("blockstate: ", blockDataOf(at))
          : fmt("blockstate: ", label, "=", blockDataOf(at)),
      ),
    ],
    [
      send(
        player(),
        label === undefined ? "blockstate: none" : fmt("blockstate: ", label, "=none"),
      ),
    ],
  );

/** Whether a far place's chunk is loaded, as one "blockstate: ..." line. */
const loaded = (at: LocationExpr, when: string): Stmt =>
  ifElse(
    chunkLoaded(at),
    [send(player(), fmt("blockstate: ", when, " loaded"))],
    [send(player(), fmt("blockstate: ", when, " not loaded"))],
  );

const survived = send(player(), "blockstate: survived");

export const blockStateScript: Script = script(
  // The state at one place, and copying a state from one place to another.
  command("bsread", null, [report(LOG)]),
  command("bscopy", null, [setBlockData(DST, blockDataOf(SRC)), report(DST)]),

  // Written by hand: a full state, one with no state at all (the
  // defaults stay), and a crop with one state left out.
  command("bsputlog", null, [setBlockData(LOG, "minecraft:oak_log[axis=x]"), report(LOG)]),
  command("bsputplain", null, [setBlockData(LOG, "oak_log"), report(LOG)]),
  command("bsputwheat", null, [setBlockData(DST, "minecraft:wheat[age=3]"), report(DST)]),

  // Nothing changes, and the statements after still run: a block
  // this server does not know, a state value it does not know,
  // and a text with no value.
  command("bsbad", null, [setBlockData(LOG, "minecraft:notablock"), report(LOG), survived]),
  command("bsbadprop", null, [
    setBlockData(LOG, "minecraft:oak_log[axis=sideways]"),
    report(LOG),
    survived,
  ]),
  command("bsvoid", null, [setBlockData(LOG, blockDataOf(NOWORLD)), report(LOG), survived]),

  // A place in a world that is not there: nothing to read, nowhere to write.
  command("bsnoworld", null, [
    report(NOWORLD, "nowhere"),
    setBlockData(NOWORLD, "minecraft:stone"),
    survived,
  ]),

  // A torch with nothing under it, with and without updates, and one on stone.
  command("bstorch", null, [setBlockData(TORCH, "minecraft:torch"), report(TORCH, "torch")]),
  command("bstorchstill", null, [
    setBlockData(TORCH, "minecraft:torch", { physics: false }),
    report(TORCH, "torch"),
  ]),
  command("bstorchok", null, [
    setBlockData(TORCH_OK, "minecraft:torch"),
    report(TORCH_OK, "torch"),
  ]),

  // A fence between two fences, written plain; and a joined
  // fence's state copied to a place with nothing around it.
  command("bsfence", null, [
    setBlockData(FENCE_MID, "minecraft:oak_fence"),
    report(FENCE_LEFT, "left"),
    report(FENCE_MID, "mid"),
    report(FENCE_RIGHT, "right"),
  ]),
  command("bsfencecopy", null, [
    setBlockData(FENCE_SRC, blockDataOf(FENCE_LEFT)),
    report(FENCE_SRC, "dst"),
  ]),
  command("bsfencestill", null, [
    setBlockData(FENCE_MID, "minecraft:oak_fence", { physics: false }),
    report(FENCE_LEFT, "left"),
    report(FENCE_MID, "mid"),
    report(FENCE_RIGHT, "right"),
  ]),

  // The two halves of a door and of a bed, each written on its own.
  command("bsdoor", null, [
    setBlockData(DOOR, "minecraft:oak_door[half=lower,facing=east]"),
    report(DOOR, "lower"),
    report(DOOR_TOP, "upper"),
  ]),
  command("bsdoorstill", null, [
    setBlockData(DOOR, "minecraft:oak_door[half=lower,facing=east]", { physics: false }),
    report(DOOR, "lower"),
    report(DOOR_TOP, "upper"),
  ]),
  command("bsbed", null, [
    setBlockData(BED, "minecraft:red_bed[part=foot,facing=east]"),
    report(BED, "foot"),
    report(BED_HEAD, "head"),
  ]),
  command("bsbedstill", null, [
    setBlockData(BED, "minecraft:red_bed[part=foot,facing=east]", { physics: false }),
    report(BED, "foot"),
    report(BED_HEAD, "head"),
  ]),

  // Places whose chunks are not loaded: reading and writing reach
  // the block anyway, as blockAt and setBlockAt do.
  command("bsfar", null, [loaded(FAR, "before"), report(FAR), loaded(FAR, "after")]),
  command("bsfarput", null, [
    loaded(FAR_PUT, "before"),
    setBlockData(FAR_PUT, "minecraft:stone"),
    loaded(FAR_PUT, "after"),
    report(FAR_PUT),
  ]),

  // The same read and write ten thousand times in one command.
  command("bsloopread", null, [
    loopRange(1, 10_000, [set(localVar("data"), blockDataOf(LOG))]),
    send(player(), "blockstate: read done"),
  ]),
  command("bsloopwrite", null, [
    loopRange(1, 10_000, [setBlockData(LOG, "minecraft:stone", { physics: false })]),
    send(player(), "blockstate: wrote still"),
  ]),
  command("bsloopwritephysics", null, [
    loopRange(1, 10_000, [setBlockData(LOG, "minecraft:stone")]),
    send(player(), "blockstate: wrote with updates"),
  ]),
);
