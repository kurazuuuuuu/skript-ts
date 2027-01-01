import { existsSync } from "node:fs";
import { join } from "node:path";
import { defineBehavior } from "../../src/behavior.js";
import type { BehaviorBot } from "../../src/behavior.js";

// vault.ts against the real Vault, with the economy of the test plugin
// (engine/test-plugin/) behind it, and against a plugin nobody installed.
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine only
  const bot = await t.connect("VaultBot");
  let guest: BehaviorBot | null = null;
  const says = async (command: string, ...expected: string[]): Promise<void> => {
    const from = bot.mark();
    bot.chat(command);
    for (const text of expected) await bot.waitNew(from, text);
  };
  try {
    if (!existsSync(join(t.serverDir, "plugins", "Vault.jar"))) {
      await says("/vaultcheck", "economy: none", "missing: none, level <none>");
      return; // run engine/fetch-libs.sh for the rest
    }
    await says("/vaultcheck", "economy: SkriptTsTest 2", "missing: none, level <none>");

    // A bare item name reaches the plugin method as its stack.
    await says("/vaultitems", "bare=stone_pickaxex1", "counted=stone_pickaxex3", "air=airx0");
    // ... and an extension handler's Call.item() the same way.
    await says("/vaultextitems", "ext-bare=stone_pickaxex1", "ext-air=airx0");
    // A text-valued call picks the object overload over item.
    await says("/vaultov", "vov=object:stone");

    await says("/vaultbuy", "A diamond costs 50 coins.");
    await says("/vaultpay VaultBot 70.5", "now 70.5");
    await says("/vaultbuy", "Here you are. Left: 20.5");
    await bot.expectInventoryItem("diamond");
    // The economy refuses, and says so in what it returns.
    await says("/vaultbuy", "A diamond costs 50 coins.");
    await says("/vaultbalance VaultBot", "has 20.5 coins");

    // The economy throws: the log says so, and the script goes on.
    await says("/vaultpay VaultBot -1", "now 20.5");

    // Someone who was here and left.
    const from = bot.mark();
    guest = await t.connect("VaultGuest", { respawn: false });
    guest.disconnect();
    guest = null;
    await bot.waitNew(from, /^VaultGuest left the game/);
    await says("/vaultpay VaultGuest 5", "now 5");
    await says("/vaultbalance VaultGuest", "has 5.0 coins");
  } finally {
    guest?.disconnect();
    bot.disconnect();
  }
});
