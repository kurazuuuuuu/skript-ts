import {
  bossBar,
  broadcast,
  chestInventory,
  closeInventory,
  command,
  currentInventoryOf,
  enderChestOf,
  fmt,
  ifElse,
  isSet,
  keyedBossBar,
  localVar,
  nameOf,
  num,
  openInventory,
  player,
  script,
  set,
  str,
  typeOf,
  wait,
} from "../src/index.js";
import type { Expr, Script, Stmt } from "../src/index.js";

// Boss bars and inventories as texts, the same in both runtimes. Measured
// on Skript 2.17.1.
//
//   /htbars           a bar says its key and its title
//   /htboxes (player) an inventory says whose it is
//   /htopen (player)  the same for the block that is open
const says = (what: string, value: Expr): Stmt => broadcast(fmt(`ht ${what}: `, value));
const bar = localVar("bar");
const box = localVar("box");
const missing = localVar("missing");

export default script(
  command("htbars", null, [
    says("titled", bossBar({ title: str("Hello") })),
    says("no title", bossBar()),
    says("keyed", keyedBossBar(str("handletexts"))),
    says("keyed titled", keyedBossBar(str("handletexts"), { title: str("Hello") })),
    set(bar, bossBar({ title: str("Hello") })),
    says("name", nameOf(bar)),
    set(bar, bossBar({ title: missing })),
    ifElse(isSet(bar), [says("missing title", str("a bar"))], [says("missing title", str("none"))]),
    set(bar, keyedBossBar(missing as never)),
    ifElse(isSet(bar), [says("missing key", str("a bar"))], [says("missing key", str("none"))]),
  ]),
  command("htboxes", null, [
    says("own", currentInventoryOf(player())),
    says("own type", typeOf(currentInventoryOf(player()))),
    says("ender chest", enderChestOf(player())),
    set(box, chestInventory(num(2), str("Box"))),
    says("chest", box),
    openInventory(player(), box),
    wait(2, "ticks"),
    says("open", currentInventoryOf(player())),
    says("open name", nameOf(currentInventoryOf(player()))),
    closeInventory(player()),
  ]),
  command("htopen", null, [
    says("block", currentInventoryOf(player())),
    says("block type", typeOf(currentInventoryOf(player()))),
  ]),
) satisfies Script;
