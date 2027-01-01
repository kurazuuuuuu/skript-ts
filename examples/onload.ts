import type { Script } from "../src/index.js";
import {
  add,
  blockAt,
  command,
  defineFn,
  fmt,
  isSet,
  item,
  localVar,
  location,
  loopPlayer,
  loopPlayers,
  memoryVar,
  not,
  onLoad,
  param,
  player,
  script,
  send,
  set,
  setBlockAt,
  typeOf,
  variable,
  wait,
  when,
} from "../src/index.js";

// What a script does when it has been loaded, core language: at the
// start of the server and at every reload.
const loads = variable("onload_loads");
const starts = variable("onload_starts");
const running = memoryVar("onload_running");
const spot = location(300, 100, 300);

const tellAll = defineFn("onloadTell", [param("news", "text")], null, [
  loopPlayers([send(loopPlayer(), localVar("news"))]),
]);

export const onLoadScript: Script = script(
  onLoad([
    // A memory variable is kept at a reload, so without it this is a start.
    when(not(isSet(running)), add(starts, 1)),
    set(running, true),
    add(loads, 1),
    setBlockAt(spot, item("gold block")),
    tellAll.stmt("onload: loaded"),
    wait(5, "ticks"),
    tellAll.stmt("onload: later"),
  ]),
  tellAll,
  command("onloadstat", null, [
    send(player(), fmt("onload stat: ", loads, " ", starts, " ", typeOf(blockAt(spot)))),
    setBlockAt(spot, item("air")),
  ]),
);
