import type { LocationExpr, Script, Stmt } from "../src/index.js";
import {
  blockAt,
  callStmt,
  chunkLoaded,
  command,
  defineFn,
  fmt,
  ifElse,
  item,
  loadChunk,
  localVar,
  location,
  loopTimes,
  loopValue,
  player,
  plus,
  asNum,
  script,
  send,
  setBlockAt,
  times,
  typeOf,
  broadcast,
} from "../src/index.js";

// Loading chunks in the background (engine-only; the build emits only
// loadchunk.ir.json). Everything happens far from every player, where no
// chunk is loaded and most were never generated.

const SPOT = location(12_000, -60, 12_000);
const CORNER = location(12_048, -60, 12_048); // three chunks away
const BRIEF = location(13_000, -60, 12_000);
const LONG = location(14_000, -60, 12_000);

const tell = (text: string): Stmt => send(player(), `loadchunk: ${text}`);
const state = (name: string, at: LocationExpr): Stmt =>
  ifElse(chunkLoaded(at), [tell(`${name} is loaded`)], [tell(`${name} is not loaded`)]);

const prepare = defineFn("lc_prepare", [], null, [
  loadChunk(SPOT, { radius: 3 }),
  broadcast("loadchunk: prepared"),
]);

export const loadChunkScript: Script = script(
  prepare,

  // The chunk is there as soon as the next statement runs.
  command("lcload", null, [
    state("spot", SPOT),
    loadChunk(SPOT),
    state("spot", SPOT),
    setBlockAt(SPOT, item("gold block")),
    send(player(), fmt("loadchunk: ", typeOf(blockAt(SPOT)))),
  ]),

  // As with wait, a function that loads a chunk does not hold up its caller.
  command("lcaround", null, [callStmt("lc_prepare"), tell("caller goes on")]),
  command("lccorner", null, [state("corner", CORNER)]),

  // One chunk after the other.
  command("lcrow", null, [
    loopTimes(5, [loadChunk(location(plus(15_000, times(asNum(loopValue()), 16)), 0, 12_000))]),
    state("row", location(15_080, 0, 12_000)),
  ]),

  // The longest time counts when several statements keep the same chunk.
  command("lckeep", null, [
    loadChunk(LONG, { keepSeconds: 90 }),
    loadChunk(LONG, { keepSeconds: 1 }),
    loadChunk(BRIEF, { keepSeconds: 1 }),
    state("brief", BRIEF),
  ]),
  command("lcbrief", null, [state("brief", BRIEF)]),
  command("lclong", null, [state("long", LONG)]),

  // Nothing to load: the trigger goes on.
  command("lcnowhere", null, [
    loadChunk(localVar("nowhere")),
    tell("no place"),
    loadChunk(location(3e9, 0, 0)),
    tell("beyond the edge"),
  ]),
);
