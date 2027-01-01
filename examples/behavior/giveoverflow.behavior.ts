import { defineBehavior, type BehaviorBot } from "../../src/behavior.js";

// giveoverflow.ts (feedback B5): giveItem overflow handling,
// which DIFFERS between the runtimes.
//
// Flow: the bot joins with a cleared inventory, /fillbags
// fills every storage slot with full stacks of dirt (through
// giveItem itself), and /giveprize tries to give one diamond
// sword that cannot fit. The filtered onPickup handler for
// diamond swords broadcasts "picked prize".
//
//   engine: the sword drops. It lies on the ground while the
//     inventory stays full, and is picked up once the test
//     clears the inventory.
//   Skript: the sword vanishes — it is neither in the
//     inventory nor on the ground. A vanilla /give to the same
//     full inventory, which does drop, is the control: it
//     proves that a dropped sword would have been seen.
//
// Probed 2026-12-09 on the real Skript 2.17.1: giving to a full
// inventory spawns no item entity, not even within the tick of
// the give. (An earlier note here said Skript drops too. This
// test then only looked for a pickup, in a world that persisted
// between runs, and never at the drop itself.)
//
// The harness's waitForMessage scans the whole message
// buffer, so the marker expectations use marks (waitNew),
// like the gameplay / events2 suites: a stale "picked
// prize" from an earlier step must never satisfy a later
// wait.
async function waitNew(
  bot: BehaviorBot,
  mark: number,
  pattern: string,
  timeoutMs = 15_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const fresh = bot.messages.slice(mark);
    const hit = fresh.find((m) => m === pattern);
    if (hit !== undefined) return hit;
    if (Date.now() >= deadline) {
      throw new Error(
        `timed out after ${timeoutMs}ms waiting for "${pattern}"; fresh messages: ${fresh.join(" | ") || "(none)"}`,
      );
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

export default defineBehavior(async (t) => {
  const bot = await t.connect("PrizeBot");
  try {
    await t.sleep(1000); // let the join sequence settle
    // Start from a cleared inventory (the welcome sample
    // hands every joining bot a wooden sword). The bot's
    // playerdata persists across runs, so a prize sword from
    // an earlier run can still be in hand — and on a busy
    // server the clear can race the join and miss. Re-issue
    // it until the leftover sword is actually gone.
    await t.console("clear PrizeBot");
    for (let attempt = 0; attempt < 10; attempt++) {
      if ((await bot.inventoryItemInfo("diamond_sword", 300)) === null) break;
      await t.console("clear PrizeBot");
      await t.sleep(300);
    }
    // Work on virgin flat ground far from the shared spawn:
    // the sandbox world accumulates dropped items and terrain
    // edits from other suites, and a naturally dropped item
    // rolls a random short distance — both make a stationary
    // bot's pickup racy. Out here the only item entity is the
    // prize sword itself.
    await t.console("tp PrizeBot 500 -60 500");
    await t.sleep(1000);

    // Fill every storage slot with a full stack of dirt,
    // through the script's own giveItem path.
    bot.chat("/fillbags");
    await bot.waitForMessage(/fillbags: done/);
    await bot.expectInventoryItem("dirt");

    // Sweep other suites' dropped items, so that any item
    // entity the bot sees from here on is the prize.
    const sweep = async (): Promise<void> => {
      await t.console("kill @e[type=minecraft:item]");
      const deadline = Date.now() + 10_000;
      while (bot.countEntities("item") > 0) {
        if (Date.now() >= deadline) throw new Error("could not sweep the dropped items");
        await t.sleep(100);
      }
    };
    await sweep();

    // 150 stones in one piece could not be saved (more than 99),
    // so the engine's giveItem drops 64, 64 and 22. Skript's drops
    // nothing. dropItem makes one piece in both runtimes.
    for (const [command, pieces] of [
      ["givemany", t.mode === "engine" ? 3 : 0],
      ["dropmany", 1],
    ] as const) {
      bot.chat(`/${command}`);
      await bot.waitForMessage(`${command}: done`);
      for (let i = 0; i < 100 && bot.countEntities("item") < pieces; i++) await t.sleep(50);
      await t.sleep(300); // one too many would come now
      const seen = bot.countEntities("item");
      if (seen !== pieces) throw new Error(`/${command} must drop ${pieces} piece(s), saw ${seen}`);
      await sweep();
    }

    // The prize cannot fit. While the bags stay full it must
    // not be picked up — no marker, and no sword in the
    // inventory. Watch for an item entity the whole time.
    const mark = bot.messages.length;
    bot.chat("/giveprize");
    await bot.waitForMessage(/giveprize: done/);
    let dropped = 0;
    const settleDeadline = Date.now() + 1500; // a pickup would fire within this window
    while (Date.now() < settleDeadline) {
      dropped = Math.max(dropped, bot.countEntities("item"));
      await t.sleep(50);
    }
    if (bot.messages.slice(mark).includes("picked prize")) {
      throw new Error("picked up the prize while the inventory was still full");
    }
    const heldBeforeClear = await bot.inventoryItemInfo("diamond_sword", 500);
    if (heldBeforeClear !== null) {
      throw new Error("prize sword is in the inventory despite a full inventory");
    }

    const expectedDrops = t.mode === "engine" ? 1 : 0;
    if (dropped !== expectedDrops) {
      throw new Error(
        `${t.mode} mode: expected ${expectedDrops} dropped item(s) after the give, saw ${dropped}`,
      );
    }
    if (t.mode === "skript") {
      // The control (see the header): from here on both modes
      // have exactly one sword lying on the ground.
      await t.console("give PrizeBot minecraft:diamond_sword");
      const controlDeadline = Date.now() + 10_000;
      while (bot.countEntities("item") !== 1) {
        if (Date.now() >= controlDeadline) {
          throw new Error(
            `control: expected the vanilla give to drop 1 item, saw ${bot.countEntities("item")}`,
          );
        }
        await t.sleep(100);
      }
    }

    // Free space from the console: the dropped sword is now
    // collectable. Teleport the bot onto the sword entity
    // itself — selected by item id, not "nearest item": in
    // a shared full-run world the nearest dropped item is
    // often another suite's debris, and the pickup must not
    // depend on where the natural drop happened to roll.
    // The filtered pickup handler's marker must then arrive
    // (mark first — the wait only counts messages from
    // here); re-teleport a few times in case the first
    // landing misses the pickup radius.
    const clearMark = bot.messages.length;
    await t.console("clear PrizeBot");
    const swordSelector =
      '@e[type=minecraft:item,limit=1,sort=nearest,nbt={Item:{id:"minecraft:diamond_sword"}}]';
    let picked = false;
    for (let attempt = 0; attempt < 4 && !picked; attempt++) {
      await t.console(`tp PrizeBot ${swordSelector}`);
      const deadline = Date.now() + 4000;
      while (Date.now() < deadline) {
        if (bot.messages.slice(clearMark).includes("picked prize")) {
          picked = true;
          break;
        }
        await t.sleep(100);
      }
    }
    if (!picked) {
      throw new Error(
        `prize sword was not picked up after the clear; fresh messages: ${bot.messages.slice(clearMark).join(" | ") || "(none)"}`,
      );
    }
    await bot.expectInventoryItem("diamond_sword");

    // Phase two: plain give() into the same full bags. Unlike
    // giveItem under the engine, what does not fit vanishes
    // in BOTH runtimes — no drop, no held sword (the docs
    // state this difference; feedback #3 measured the engine
    // side).
    await t.console("clear PrizeBot");
    for (let attempt = 0; attempt < 10; attempt++) {
      if ((await bot.inventoryItemInfo("diamond_sword", 300)) === null) break;
      await t.console("clear PrizeBot");
      await t.sleep(300);
    }
    await t.console("tp PrizeBot 500 -60 500");
    await t.sleep(1000);
    bot.chat("/fillbags");
    await bot.waitForMessage(/fillbags: done/);
    await bot.expectInventoryItem("dirt");
    await sweep();
    bot.chat("/giveplain");
    await bot.waitForMessage(/giveplain: done/);
    let plainDropped = 0;
    const plainDeadline = Date.now() + 1500;
    while (Date.now() < plainDeadline) {
      plainDropped = Math.max(plainDropped, bot.countEntities("item"));
      await t.sleep(50);
    }
    if (plainDropped !== 0) {
      throw new Error(
        `${t.mode} mode: plain give() must vanish, saw ${plainDropped} dropped item(s)`,
      );
    }
    if ((await bot.inventoryItemInfo("diamond_sword", 500)) !== null) {
      throw new Error("plain give() sword is in the inventory despite a full inventory");
    }
    await t.console("clear PrizeBot");
  } finally {
    bot.disconnect();
  }
});
