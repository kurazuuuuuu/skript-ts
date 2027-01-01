import type { Script } from "../src/index.js";
import {
  command,
  fmt,
  localVar,
  player,
  resetTabName,
  script,
  send,
  set,
  setTabList,
  setTabName,
  setTabOrder,
} from "../src/index.js";

// The Tab player list (engine-only; the build emits only
// tablist.ir.json). Every command changes only the player who
// ran it, and answers "tablist: ...", so examples/behavior/
// tablist.behavior.ts can pin what the packets carry for that
// one player. Nothing is set on join here: the suite pins the
// bare join defaults first, and a real setup applies these in
// its own onJoin (docs/reference/tab-list.md).
export const tabListScript: Script = script(
  // Header and footer together: a hex color, a second line and a
  // § code, all through the showing path send uses.
  command("tabhf", null, [
    setTabList(player(), {
      header: "<#FF8800>Welcome<newline>Second line",
      footer: "§7Footer line",
    }),
    send(player(), "tablist: hf done"),
  ]),
  // One side at a time: the other side stays as it is.
  command("tabhead", null, [
    setTabList(player(), { header: "Header2" }),
    send(player(), "tablist: head done"),
  ]),
  command("tabfoot", null, [
    setTabList(player(), { footer: "Footer2" }),
    send(player(), "tablist: foot done"),
  ]),
  // An empty text clears its side.
  command("tabclear", null, [
    setTabList(player(), { header: "", footer: "" }),
    send(player(), "tablist: clear done"),
  ]),
  // The name in the list only (a rank in front of the name, as
  // a server might): the name over the head and in chat stay.
  command("tabname", null, [
    setTabName(player(), fmt("§6[VIP] ", player())),
    send(player(), "tablist: name done"),
  ]),
  command("tabnameempty", null, [
    setTabName(player(), ""),
    send(player(), "tablist: name empty done"),
  ]),
  command("tabresetname", null, [
    resetTabName(player()),
    send(player(), "tablist: name reset done"),
  ]),
  // The relative order in the list.
  command("taborder", null, [setTabOrder(player(), 42), send(player(), "tablist: order done")]),
  command("taborder0", null, [setTabOrder(player(), 0), send(player(), "tablist: order0 done")]),
  command("tabordereq", null, [setTabOrder(player(), 7), send(player(), "tablist: ordereq done")]),
  command("taborderneg", null, [
    setTabOrder(player(), -5),
    send(player(), "tablist: orderneg done"),
  ]),
  command("tabfrac14", null, [setTabOrder(player(), 1.4), send(player(), "tablist: frac14 done")]),
  command("tabfrac15", null, [setTabOrder(player(), 1.5), send(player(), "tablist: frac15 done")]),
  command("tabfracneg15", null, [
    setTabOrder(player(), -1.5),
    send(player(), "tablist: fracneg15 done"),
  ]),
  // A value that is no number (a text, and no value at all)
  // changes no order, and the statements after still run.
  command("tabbadorder", null, [
    set(localVar("tabx"), "x"),
    setTabOrder(player(), localVar("tabx")),
    setTabOrder(player(), localVar("tabunset")),
    send(player(), "tablist: badorder survived"),
  ]),
  // No value where a text belongs, and no player as the target:
  // nothing changes, and the statements after still run.
  command("tabnovalue", null, [
    setTabName(player(), localVar("tabunset")),
    setTabList(player(), { header: localVar("tabunset"), footer: "should-not-show" }),
    send(player(), "tablist: novalue survived"),
  ]),
  command("tabnotarget", null, [
    setTabName(localVar("tabunset"), "x"),
    setTabOrder(localVar("tabunset"), 3),
    setTabList(localVar("tabunset"), { header: "x" }),
    send(player(), "tablist: notarget survived"),
  ]),
);
