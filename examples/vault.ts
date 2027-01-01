import {
  argument,
  cmdArg,
  command,
  definePluginApi,
  fmt,
  give,
  ifElse,
  player,
  script,
  send,
  stopTrigger,
  unless,
} from "../src/index.js";
import type { Script } from "../src/index.js";

// Money from another plugin, without writing Java: Vault's Economy, which
// EssentialsX and most other economy plugins provide. Engine only
// (docs/reference/plugin-apis.md).
//
//   /vaultcheck          whether there is an economy, and a second plugin
//                        that nobody has installed
//   /vaultpay <p> <n>    give money to a player, also one who is offline
//   /vaultbalance <p>    what a player has
//   /vaultbuy            a diamond for 50 coins
export const economy = definePluginApi({
  namespace: "economy",
  plugin: "Vault",
  service: "net.milkbowl.vault.economy.Economy",
  statements: {
    pay: {
      args: { player: "player", amount: "number" },
      call: "depositPlayer($player, $amount)",
    },
  },
  expressions: {
    balance: { args: { player: "player" }, returns: "number", call: "getBalance($player)" },
    name: { returns: "text", call: "getName()" },
    places: { returns: "number", call: "fractionalDigits()" },
    written: { args: { amount: "number" }, returns: "text", call: "format($amount)" },
  },
  conditions: {
    // True when the money was there and has been taken.
    take: {
      args: { player: "player", amount: "number" },
      call: "withdrawPlayer($player, $amount).transactionSuccess()",
    },
  },
});

// Not installed: the script loads all the same, with a warning in the log.
const missing = definePluginApi({
  namespace: "missing",
  plugin: "NobodyHasThisPlugin",
  statements: { act: { call: "act()" } },
  expressions: { level: { returns: "number", call: "level()" } },
});

export const vaultScript: Script = script(
  command("vaultcheck", null, [
    ifElse(
      economy.available(),
      [send(player(), fmt("economy: ", economy.name(), " ", economy.places()))],
      [send(player(), "economy: none")],
    ),
    missing.act(),
    ifElse(
      missing.available(),
      [send(player(), "missing: there")],
      [send(player(), fmt("missing: none, level ", missing.level()))],
    ),
  ]),
  command(
    "vaultpay",
    [cmdArg("offlinePlayer"), cmdArg("number")],
    [
      economy.pay({ player: argument(1), amount: argument(2) }),
      send(player(), fmt("now ", economy.balance({ player: argument(1) }))),
    ],
  ),
  command(
    "vaultbalance",
    [cmdArg("offlinePlayer")],
    [
      send(
        player(),
        fmt("has ", economy.written({ amount: economy.balance({ player: argument(1) }) })),
      ),
    ],
  ),
  command("vaultbuy", null, [
    unless(
      economy.take({ player: player(), amount: 50 }),
      send(player(), "A diamond costs 50 coins."),
      stopTrigger(),
    ),
    give(player(), "diamond", 1),
    send(player(), fmt("Here you are. Left: ", economy.balance({ player: player() }))),
  ]),
);
