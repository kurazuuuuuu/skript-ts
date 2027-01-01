import type { Script } from "../src/index.js";
import {
  command,
  fmt,
  ifElse,
  localVar,
  onFirstJoin,
  onJoin,
  onQuit,
  player,
  script,
  send,
  setJoinMessage,
  setQuitMessage,
  startsWith,
  wait,
} from "../src/index.js";

// The join and quit lines (engine-only; the build emits only
// joinquit.ir.json). Each handler acts only for players whose name
// starts with "Jq", so that nothing changes for anybody else.
const named = (prefix: string) => startsWith(fmt(player()), prefix);

export const joinQuitScript: Script = script(
  onJoin([
    ifElse(named("JqFancy"), [setJoinMessage(fmt("<#FF8800>&l+ &r", player()))]),
    ifElse(named("JqQuiet"), [setJoinMessage(null)]),
    // A variable nobody set has no value: the default line stays.
    ifElse(named("JqKeep"), [setJoinMessage(localVar("unset"))]),
    // Too late: the server has sent its line before the wait ends.
    ifElse(named("JqEmpty"), [setJoinMessage("")]),
    ifElse(named("JqLate"), [
      wait(2, "ticks"),
      setJoinMessage("too late"),
      send(player(), "joinquit: late done"),
    ]),
    ifElse(named("JqBoth"), [setJoinMessage(fmt("again ", player()))]),
  ]),
  // A first join runs both events, in the order of the script when
  // their priorities are equal: the later one's message is the one sent.
  onFirstJoin([ifElse(named("JqBoth"), [setJoinMessage(fmt("welcome ", player()))])]),
  onQuit([
    ifElse(named("JqFancy"), [setQuitMessage(fmt("§c- ", player()))]),
    ifElse(named("JqQuiet"), [setQuitMessage(null)]),
    ifElse(named("JqKeep"), [setQuitMessage(localVar("unset"))]),
  ]),
  // Outside the two events there is no line to set.
  command("jqcmd", null, [
    setJoinMessage("from a command"),
    setQuitMessage(null),
    send(player(), "joinquit: cmd done"),
  ]),
);
