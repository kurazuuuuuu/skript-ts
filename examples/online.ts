import type { Script } from "../src/index.js";
import {
  broadcast,
  command,
  ifElse,
  isOnline,
  localVar,
  not,
  player,
  script,
  send,
  set,
  str,
  variable,
  wait,
  when,
} from "../src/index.js";

// Whether a player is still on the server: the check to make after a
// wait (or a loadChunk), when the player may have left meanwhile. The
// same in both runtimes; examples/behavior/online.behavior.ts pins it.
//
//   /onkeep     (player) keep this player in a variable
//   /oncheck    (console) say whether the kept player is here
//   /onwaitback (player) wait, then say whether still here (broadcast)
export const onlineScript: Script = script(
  command("onkeep", null, [
    set(variable("onlineguest"), player()),
    send(player(), str("online: kept")),
  ]),
  command("oncheck", null, [
    ifElse(
      isOnline(variable("onlineguest")),
      [broadcast(str("online guest: here"))],
      [broadcast(str("online guest: gone"))],
    ),
    ifElse(
      not(isOnline(variable("onlineguest"))),
      [broadcast(str("online guest: not here"))],
      [broadcast(str("online guest: still here"))],
    ),
    ifElse(
      isOnline(localVar("nothing")),
      [broadcast(str("online nobody: here"))],
      [broadcast(str("online nobody: gone"))],
    ),
    ifElse(
      isOnline(player()),
      [broadcast(str("online console: here"))],
      [broadcast(str("online console: gone"))],
    ),
    // Without an else, not() keeps Skript's native negated form
    // (`is not online`), so the suite executes that form in both modes.
    when(not(isOnline(variable("onlineguest"))), broadcast(str("online guest not: gone"))),
    when(not(isOnline(player())), broadcast(str("online console not: gone"))),
  ]),
  command("onwaitback", null, [
    wait(3, "seconds"),
    ifElse(
      isOnline(player()),
      [broadcast(str("online after wait: here"))],
      [broadcast(str("online after wait: gone"))],
    ),
  ]),
);
