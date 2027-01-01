import type { BlockExprInput, Cond, Script } from "../src/index.js";
import {
  and,
  broadcast,
  cancelEvent,
  changeCause,
  changeSource,
  eventBlock,
  eventEntity,
  eventItem,
  fmt,
  greaterOrEqual,
  isSet,
  lessThan,
  onBlockChange,
  onCampfireCook,
  onCrafterCraft,
  player,
  script,
  typeOf,
  when,
  xOf,
  yOf,
  zOf,
} from "../src/index.js";

// A protected plot (x 820 to 829, z 780 to 789), engine-only: whatever
// is about to change a block of it is stopped by one handler.
// blockchanges.ts does the same in the core language, event by event.
const within = (block: BlockExprInput, from: number, to: number): Cond =>
  and(
    greaterOrEqual(xOf(block), from),
    lessThan(xOf(block), to),
    greaterOrEqual(zOf(block), 780),
    lessThan(zOf(block), 790),
  );
const inPlot = within(eventBlock(), 820, 830);
/** The plot and the ground beside it, to leave the rest of the world alone. */
const nearby = within(eventBlock(), 812, 840);

export const blockWatchScript: Script = script(
  onBlockChange([when(inPlot, cancelEvent())]),

  // Tell who or what it was; runs after the handler above.
  onBlockChange(
    [
      when(
        nearby,
        broadcast(fmt(changeCause(), ": ", typeOf(eventBlock()), " by ", player())),
        when(
          isSet(changeSource()),
          broadcast(fmt(changeCause(), " from ", typeOf(changeSource()))),
        ),
      ),
    ],
    { cause: ["break", "place", "bucket", "piston", "flow", "fire", "dispenser"] },
  ),
  onBlockChange(
    [
      when(
        nearby,
        broadcast(
          fmt(
            typeOf(eventEntity()),
            " ",
            changeCause(),
            ": ",
            typeOf(eventBlock()),
            " by ",
            player(),
          ),
        ),
      ),
    ],
    { cause: ["trample", "explosion", "entity"] },
  ),
  onBlockChange(
    [
      when(
        nearby,
        broadcast(
          fmt("grows: ", xOf(eventBlock()), " ", yOf(eventBlock()), " ", zOf(eventBlock())),
        ),
      ),
    ],
    { cause: "growth" },
  ),

  onCrafterCraft([
    when(nearby, broadcast(fmt(typeOf(eventBlock()), " makes ", typeOf(eventItem())))),
    when(inPlot, cancelEvent()),
  ]),
  onCampfireCook([
    when(nearby, broadcast(fmt(typeOf(eventBlock()), " cooks ", typeOf(eventItem())))),
    when(inPlot, cancelEvent()),
  ]),
);
