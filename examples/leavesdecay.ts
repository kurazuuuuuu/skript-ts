import type { Script } from "../src/index.js";
import {
  broadcast,
  cancelEvent,
  command,
  deleteVar,
  fmt,
  isSet,
  num,
  onLeavesDecay,
  script,
  set,
  variable,
  when,
} from "../src/index.js";

// Leaves about to decay (too far from a log, not placed by a player):
// say which block it is, and keep it while /decaykeep is in effect. The
// same in both runtimes; examples/behavior/leavesdecay.behavior.ts pins
// it (the suite raises random_tick_speed by console command).
//
//   /decaykeep   (console) keep decaying leaves from now on
//   /decayclear  (console) let them decay again
export const leavesDecayScript: Script = script(
  onLeavesDecay((ctx) => [
    broadcast(fmt("decay: ", ctx.eventBlock())),
    when(isSet(variable("decaykeep")), cancelEvent()),
  ]),
  command("decaykeep", null, [set(variable("decaykeep"), num(1))]),
  command("decayclear", null, [deleteVar(variable("decaykeep"))]),
);
