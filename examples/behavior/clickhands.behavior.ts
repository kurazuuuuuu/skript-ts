import { defineBehavior } from "../../src/behavior.js";

// clickhands.ts (engine-only): the `hand` option of onRightClick and
// clickedHand().
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return;
  const bot = await t.connect("HandBot");
  try {
    await t.passTicks(20);
    await t.console("gamemode survival HandBot");
    await t.console("clear HandBot");
    await t.console("tp HandBot 660.5 -60 640.5 0 0");
    await t.waitForLoaded(656, 636, 665, 645);
    await t.passTicks(16);
    await t.console("fill 656 -60 636 665 -56 645 air");
    await t.console("setblock 660 -60 642 purpur_block");
    await t.console("setblock 661 -60 642 oak_log");
    await t.console("item replace entity HandBot weapon.mainhand with stick");
    await t.console("item replace entity HandBot weapon.offhand with compass");
    await t.passTicks(10);
    const block = { x: 660, y: -60, z: 642 };
    const expectClicks = async (
      what: string,
      expected: readonly string[],
      act: () => Promise<void>,
    ): Promise<void> => {
      let got: string[] = [];
      // Packets that belong into one tick can fall on both sides of its
      // end, though rarely; then they are clicks of their own.
      for (let attempt = 0; attempt < 3; attempt++) {
        const mark = bot.messages.length;
        await act();
        await t.passTicks(16);
        got = bot.messages.slice(mark).filter((m) => /^(click|main|off|any) /.test(m));
        if (got.join(" | ") === expected.join(" | ")) return;
      }
      throw new Error(`${what}: expected ${expected.join(" | ")}; got ${got.join(" | ")}`);
    };
    const click = (hands: readonly ("main" | "off")[], expected: readonly string[]) =>
      expectClicks(`clicked with ${hands.join("+")}`, expected, () => bot.rightClick(block, hands));
    await click(["main"], ["click main stick", "main stick", "any main"]);
    await click(["off"], ["click off compass", "off compass", "any off"]);
    await click(
      ["main", "off"],
      ["click main stick", "main stick", "any main", "off compass", "any off"],
    );
    // The same hand twice in a tick is one click.
    await click(["main", "main"], ["click main stick", "main stick", "any main"]);

    // A left click takes the place of the click, as in Skript, and so does
    // a click on another block; the handlers with a hand see them all.
    await expectClicks("a left click before", ["main stick", "any main"], async () => {
      bot.swingArm();
      await bot.rightClick(block, ["main"]);
    });
    await t.console("setblock 659 -60 642 purpur_block");
    await expectClicks(
      "clicks on two blocks",
      ["click main stick", "main stick", "any main", "main stick", "any main"],
      () => bot.rightClick([block, { ...block, x: 659 }], ["main"]),
    );

    // A handler for the off hand sees it after the main hand, too.
    await t.console("item replace entity HandBot weapon.offhand with golden_axe");
    await t.passTicks(6);
    await bot.rightClick({ x: 661, y: -60, z: 642 }, ["main", "off"]);
    await t.passTicks(10);
    if (bot.blockNameAt(661, -60, 642) !== "oak_log") {
      throw new Error("the off hand's axe stripped the log although its event was cancelled");
    }
    // Nor does a repeat get through, after a click on something else.
    await bot.rightClick([block, { ...block, x: 661 }, { ...block, x: 661 }], ["off"]);
    await t.passTicks(10);
    if (bot.blockNameAt(661, -60, 642) !== "oak_log") {
      throw new Error("a repeated click stripped the log although the first was cancelled");
    }

    // The item in the hand shares the fate of the hand's click, also when
    // something else came first in the tick.
    await t.console("summon pig 660.5 -60 642.5 {NoAI:1b,Tags:[untouchable]}");
    for (let attempt = 0; attempt < 3; attempt++) {
      await t.console("item replace entity HandBot weapon.offhand with snowball 5");
      await t.passTicks(10);
      const mark = bot.messages.length;
      await bot.rightClick([block, { entity: "pig" }, "air"], ["off"]);
      await t.passTicks(6);
      await t.console(
        'execute if items entity HandBot weapon.offhand snowball[count=5] run tellraw HandBot "kept"',
      );
      await t.passTicks(6);
      if (!bot.messages.slice(mark).includes("kept")) {
        throw new Error("the snowball was thrown after its click was cancelled");
      }
    }
  } finally {
    await t.console("kill @e[type=pig,tag=untouchable]");
    bot.disconnect();
  }
});
