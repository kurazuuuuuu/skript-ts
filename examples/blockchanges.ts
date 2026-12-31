import type { BlockExprInput, Cond, Script, Stmt, TopLevel } from "../src/index.js";
import {
  and,
  broadcast,
  brewingResults,
  cancelEvent,
  eventBlock,
  eventEntity,
  explodedBlocks,
  fmt,
  futureBlock,
  greaterOrEqual,
  hangingEntity,
  hangingRemover,
  isSet,
  lessThan,
  locationOf,
  loopList,
  loopValue,
  movedBlocks,
  onBlockBreak,
  onBlockBurn,
  onBlockFlow,
  onBlockIgnite,
  onBlockPlace,
  onBrew,
  onBucketEmpty,
  onBucketFill,
  onEntityChangeBlock,
  onExplode,
  onHangingBreak,
  onPistonExtend,
  onPistonRetract,
  onPressurePlate,
  onTripwire,
  player,
  script,
  spareBlock,
  typeOf,
  when,
  xOf,
  zOf,
} from "../src/index.js";

// A protected plot, core language: x 780 to 789, z 780 to 789. Next to
// digging and building (onBlockBreak, onBlockPlace), these are the ways
// to change what stands on it. Everything is announced, and stopped
// where it would touch the plot.
type Place = BlockExprInput | ReturnType<typeof hangingEntity> | ReturnType<typeof loopValue>;
const within = (place: Place, from: number, to: number): Cond =>
  and(
    greaterOrEqual(xOf(locationOf(place as BlockExprInput)), from),
    lessThan(xOf(locationOf(place as BlockExprInput)), to),
    greaterOrEqual(zOf(locationOf(place as BlockExprInput)), 780),
    lessThan(zOf(locationOf(place as BlockExprInput)), 790),
  );
const inPlot = (place: Place): Cond => within(place, 780, 790);
/** The plot and the ground beside it, to leave the rest of the world alone. */
const nearby = (place: Place): Cond => within(place, 775, 800);

/** Announce what happens to a block nearby, and stop it inside the plot. */
const guard = (what: string, block: BlockExprInput = eventBlock()): readonly Stmt[] => [
  when(nearby(block), broadcast(fmt(what, " ", typeOf(eventBlock()), " by ", player()))),
  when(inPlot(block), cancelEvent()),
];
/** The same for fire and liquids, which have no player to name. */
const quiet = (what: string, block: BlockExprInput): readonly Stmt[] => [
  when(inPlot(block), broadcast(fmt(what, " ", typeOf(eventBlock()))), cancelEvent()),
];
const seen = (what: string): readonly Stmt[] => [
  when(nearby(eventBlock()), broadcast(fmt(what, typeOf(eventBlock())))),
  when(nearby(hangingEntity()), broadcast(fmt(what, typeOf(hangingEntity())))),
];
const piston = (on: (body: readonly Stmt[]) => TopLevel, what: string): TopLevel =>
  on([
    loopList(movedBlocks(), [
      when(nearby(loopValue()), broadcast(fmt(what, " ", typeOf(loopValue())))),
      when(inPlot(loopValue()), cancelEvent()),
    ]),
  ]);

export const blockChangesScript: Script = script(
  onBucketFill(guard("fill")),
  onBucketEmpty(guard("empty")),
  piston(onPistonExtend, "push"),
  piston(onPistonRetract, "pull"),
  // The blocks of the plot stay; the others are destroyed.
  onExplode([
    loopList(explodedBlocks(), [
      when(nearby(loopValue()), broadcast(fmt("an explosion hits ", typeOf(loopValue())))),
      when(inPlot(loopValue()), spareBlock(loopValue())),
    ]),
  ]),
  onBlockFlow(quiet("flow", futureBlock())),
  onBlockIgnite(guard("ignite")),
  onBlockBurn(quiet("burn", eventBlock())),
  onPressurePlate(guard("plate")),
  onTripwire(guard("tripwire")),
  // Trampled farmland.
  onEntityChangeBlock([
    when(
      nearby(eventBlock()),
      broadcast(fmt(typeOf(eventEntity()), " changes ", typeOf(eventBlock()), " by ", player())),
    ),
    when(inPlot(eventBlock()), cancelEvent()),
  ]),
  onBrew([
    when(
      nearby(eventBlock()),
      loopList(brewingResults(), [broadcast(fmt("a bottle from the ", typeOf(eventBlock())))]),
      when(inPlot(eventBlock()), cancelEvent()),
    ),
  ]),
  onHangingBreak([
    when(
      nearby(hangingEntity()),
      when(
        isSet(hangingRemover()),
        broadcast(fmt(typeOf(hangingRemover()), " breaks ", typeOf(hangingEntity()))),
      ),
      when(inPlot(hangingEntity()), cancelEvent()),
    ),
  ]),
  // To Skript, buckets and item frames are also broken and placed. A
  // later priority leaves out what was stopped above.
  onBlockBreak(seen("broken: "), { priority: "highest" }),
  onBlockPlace(seen("placed: "), { priority: "highest" }),
);
