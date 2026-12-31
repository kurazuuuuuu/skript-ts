import { defineBehavior } from "../../src/behavior.js";

// clickhands.ts (engine-only): the `hand` option of onRightClick and
// clickedHand().
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return;
  const bot = await t.connect("HandBot");
  try {
    await t.sleep(1000);
    await t.console("gamemode survival HandBot");
    await t.console("clear HandBot");
    await t.console("tp HandBot 660.5 -60 640.5 0 0");
    await t.sleep(800);
    await t.console("fill 656 -60 636 665 -56 645 air");
    await t.console("setblock 660 -60 642 purpur_block");
    await t.console("setblock 661 -60 642 oak_log");
    await t.console("item replace entity HandBot weapon.mainhand with stick");
    await t.console("item replace entity HandBot weapon.offhand with compass");
    await t.sleep(500);
    const click = async (
      hands: readonly ("main" | "off")[],
      expected: readonly string[],
    ): Promise<void> => {
      const mark = bot.messages.length;
      await bot.rightClick({ x: 660, y: -60, z: 642 }, hands);
      await t.sleep(800);
      const got = bot.messages.slice(mark).filter((m) => /^(click|main|off|any) /.test(m));
      if (got.join(" | ") !== expected.join(" | ")) {
        throw new Error(
          `clicked with ${hands.join("+")}: expected ${expected.join(" | ")}; got ${got.join(" | ")}`,
        );
      }
    };
    await click(["main"], ["click main stick", "main stick", "any main"]);
    await click(["off"], ["click off compass", "off compass", "any off"]);
    await click(
      ["main", "off"],
      ["click main stick", "main stick", "any main", "off compass", "any off"],
    );
    // The same hand twice in a tick is one click.
    await click(["main", "main"], ["click main stick", "main stick", "any main"]);

    // A handler for the off hand sees it after the main hand, too.
    await t.console("item replace entity HandBot weapon.offhand with golden_axe");
    await t.sleep(300);
    await bot.rightClick({ x: 661, y: -60, z: 642 }, ["main", "off"]);
    await t.sleep(500);
    if (bot.blockNameAt(661, -60, 642) !== "oak_log") {
      throw new Error("the off hand's axe stripped the log although its event was cancelled");
    }
  } finally {
    bot.disconnect();
  }
});
