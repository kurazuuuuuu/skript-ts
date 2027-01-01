import { defineBehavior } from "../../src/behavior.js";

// Leaves decay, and cancelling the event keeps them, in both runtimes.
// The leaves stand away from any log with distance 7, so random ticks
// decay them; the chunk is kept loaded by forceload.
export default defineBehavior(async (t) => {
  const bot = await t.connect("DecayBot");
  try {
    await t.console("forceload add 1600 1600");
    await t.console("tp DecayBot 1604.5 -60 1600.5");
    await t.sleep(1500);
    await t.console("gamerule random_tick_speed 1000");
    const placeLeaves = async (): Promise<void> => {
      await t.console("setblock 1600 -60 1600 oak_log strict");
      await t.console("setblock 1607 -60 1600 oak_leaves[distance=7,persistent=false] strict");
      await t.console("setblock 1607 -59 1600 oak_leaves[distance=7,persistent=false] strict");
    };

    /** Ask the server itself (the bot's view of a block can lag). */
    const blockIs = async (block: string): Promise<boolean> => {
      const answer = `block-check-${Math.random().toString(36).slice(2)}.`;
      const mark = bot.messages.length;
      await t.console(`execute if block 1607 -59 1600 ${block} run say ${answer}`);
      return bot.messages.slice(mark).some((line) => line.includes(answer));
    };

    // Without keeping: the handler sees the block, and it decays away.
    await placeLeaves();
    const decayed = bot.waitForMessage("decay: 'oak leaves' at 1607.5, -59.5, 1600.5");
    await decayed;
    let gone = false;
    for (let i = 0; i < 100 && !gone; i++) {
      gone = await blockIs("air");
      if (!gone) await t.sleep(100);
    }
    if (!gone) throw new Error("the leaves did not decay");

    // With keeping: the handler still sees them, and they stay.
    await t.console("decaykeep");
    await t.sleep(500);
    const keptMark = bot.mark();
    const kept = bot.waitNew(keptMark, /decay: 'oak leaves' at 1607\.5, -59\.5, 1600\.5/);
    await placeLeaves();
    await kept;
    await t.sleep(3000);
    if (!(await blockIs("oak_leaves"))) {
      throw new Error("kept leaves are not oak_leaves any more");
    }
  } finally {
    await t.console("decayclear");
    await t.console("gamerule random_tick_speed 0");
    await t.console("setblock 1607 -60 1600 air");
    await t.console("setblock 1607 -59 1600 air");
    await t.console("setblock 1600 -60 1600 air");
    await t.console("forceload remove 1600 1600");
    bot.disconnect();
  }
});
