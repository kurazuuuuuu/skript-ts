import {
  add,
  broadcast,
  command,
  deleteVar,
  fmt,
  listAdd,
  listSize,
  memoryList,
  memoryVar,
  player,
  script,
  set,
  variable,
} from "../src/index.js";
import type { Script } from "../src/index.js";

// Memory-only variables (feedback #7): memoryVar()/memoryList()
// are variable()/listVar() under a "-"-prefixed name, which
// neither runtime writes to its store file (Skript's
// variables.csv, the engine's variables.json), so the values
// live for the session — across script reloads, gone at a
// restart — in both runtimes. Probed on the real Skript 2.17.1:
// after a shutdown the csv holds the plain variable below but
// not the "-" ones, and after a restart the "-" values read as
// not set while the plain one survives.
//
// /memset stores a per-player place, a plain counter and one
// queue entry, plus a persistent coin for contrast. /memget
// reads them all back; /memclear deletes the counter.
export const memoryvarScript: Script = script(
  command("memset", null, [
    set(memoryVar("last_place", player()), "spawn"),
    add(memoryVar("counter"), 1),
    deleteVar(memoryList("queue")),
    listAdd(memoryList("queue"), "ticket"),
    set(variable("perm_coin", player()), 5),
    broadcast("memset done"),
  ]),
  command("memget", null, [
    broadcast(
      fmt(
        "place=",
        memoryVar("last_place", player()),
        " count=",
        memoryVar("counter"),
        " queue=",
        memoryList("queue"),
        " qsize=",
        listSize(memoryList("queue")),
        " coin=",
        variable("perm_coin", player()),
      ),
    ),
  ]),
  command("memclear", null, [
    deleteVar(memoryVar("counter")),
    broadcast(fmt("cleared=", memoryVar("counter"))),
  ]),
);
