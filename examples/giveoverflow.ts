import {
  broadcast,
  command,
  dropItem,
  give,
  giveItem,
  item,
  loopTimes,
  num,
  onPickup,
  player,
  script,
  send,
  str,
  withAmount,
} from "../src/index.js";
import type { Script } from "../src/index.js";

// giveItem overflow (feedback B5): what happens when the
// target inventory has no room for the given item. The
// runtimes differ: the engine drops the un-fitted remainder
// naturally at the player's feet, so it can be picked back
// up once space exists, while under the real Skript the item
// VANISHES (probed 2026-12-09 on Skript 2.17.1). The behavior
// suite pins both.
//
// /fillbags fills every storage slot with a full stack of
// dirt through giveItem itself, so the same give path is
// exercised on the way in. /giveprize then tries to hand
// over one diamond sword: with no free slot it cannot fit.
// The filtered pickup handler broadcasts the marker the
// behavior test waits for once a dropped sword is collected
// after a clear.
//
// Plain give() differs again: what does not fit VANISHES in
// both runtimes (the engine discards the addItem leftovers
// of give(), and Skript's give effect drops nothing). The
// suite's second phase drives /giveplain into full bags and
// pins the empty ground in both modes.
export const giveoverflowScript: Script = script(
  command("fillbags", null, [
    // 36 storage slots x a full stack of 64 dirt each.
    loopTimes(num(36), [giveItem(player(), withAmount(item("dirt"), num(64)))]),
    send(player(), str("fillbags: done")),
  ]),
  command("giveprize", null, [
    giveItem(player(), item("diamond sword")),
    send(player(), str("giveprize: done")),
  ]),
  command("giveplain", null, [
    give(player(), "diamond sword", 1),
    send(player(), str("giveplain: done")),
  ]),
  // More than 99 in one piece cannot be saved, so the engine drops
  // what does not fit in pieces of 64. dropItem makes one piece.
  command("givemany", null, [
    giveItem(player(), withAmount(item("stone"), 150)),
    send(player(), str("givemany: done")),
  ]),
  command("dropmany", null, [
    dropItem(withAmount(item("stone"), 150), player()),
    send(player(), str("dropmany: done")),
  ]),
  onPickup([broadcast(str("picked prize"))], { item: "diamond sword" }),
);
