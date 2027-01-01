import {
  add,
  broadcast,
  call,
  command,
  defineFunction,
  deleteVar,
  fmt,
  orElse,
  player,
  returnValue,
  script,
  set,
  times,
  variable,
} from "../src/index.js";
import type { Script } from "../src/index.js";

// The value or its default (feedback #9): orElse(variable(
// "coin", player), 0) reads 0 while the variable is unset and
// the stored value once set — Skript's own `x otherwise y`,
// probed on the real 2.17.1: the value expression runs exactly
// once whether it stands or not (the bump/maybe functions show
// it), a set-but-empty value stands (the empty text below),
// and the form is always parenthesized because `otherwise`
// binds looser than Skript's arithmetic (the times() reads).
//
// /orshow deletes first, so every fallback fires; /orbelow
// then sets the variables, so every value stands instead.
export const orelseScript: Script = script(
  defineFunction("bump", [], "number", [add(variable("bumps"), 1), returnValue(variable("bumps"))]),
  defineFunction("maybe", [], "number", [add(variable("maybes"), 1)]),
  command("orshow", null, [
    deleteVar(variable("coin", player())),
    deleteVar(variable("orelse_empty")),
    deleteVar(variable("bumps")),
    deleteVar(variable("maybes")),
    set(variable("orelse_empty"), ""),
    set(variable("orelse_ten"), 10),
    broadcast(
      fmt(
        "coin=",
        orElse(variable("coin", player()), 0),
        " name=",
        orElse(variable("orelse_name"), "anon"),
        " empty=",
        orElse(variable("orelse_empty"), "def"),
        " ten=",
        times(orElse(variable("orelse_ten"), 2), 3),
        " unsettimes=",
        times(orElse(variable("orelse_missing"), 2), 3),
        " flag=",
        orElse(variable("orelse_flag"), true),
      ),
    ),
    broadcast(fmt("bump=", orElse(call("bump"), 7), " bumps=", variable("bumps"))),
    broadcast(fmt("maybe=", orElse(call("maybe"), 7), " maybes=", variable("maybes"))),
  ]),
  command("orbelow", null, [
    set(variable("coin", player()), 42),
    broadcast(fmt("coin=", orElse(variable("coin", player()), 0))),
  ]),
);
