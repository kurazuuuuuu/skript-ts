import type { Script } from "../src/index.js";
import {
  broadcast,
  cancelEvent,
  equals,
  eventFishingState,
  fmt,
  ifElse,
  nameOf,
  onFishCast,
  onFishingStateChange,
  player,
  script,
  str,
} from "../src/index.js";

// Fishing handlers of two kinds share one set of priority
// slots (issue #224): a handler that cancels the cast at
// "low" does not stop the other kind's handler in the same
// slot, but no later slot runs after the cancel. The
// handlers are declared out of slot order on purpose. Every
// suite shares one server, so all of it only answers the
// fishingprio suite's own bot: nobody else's cast is
// cancelled or announced here.
const mine = equals(nameOf(player()), str("FishPrioBot"));

export const fishingprioScript: Script = script(
  onFishingStateChange(
    [ifElse(mine, [broadcast(fmt("[fishprio] state-normal ", eventFishingState()))])],
    {
      priority: "normal",
    },
  ),
  onFishCast([ifElse(mine, [broadcast("[fishprio] cast-low"), cancelEvent()])], {
    priority: "low",
  }),
  onFishingStateChange(
    [ifElse(mine, [broadcast(fmt("[fishprio] state-low ", eventFishingState()))])],
    {
      priority: "low",
    },
  ),
);
