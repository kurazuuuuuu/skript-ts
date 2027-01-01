import { defineBehavior } from "../../src/behavior.js";

// extitem.ts against the test plugin's extension handler (engine
// mode only; the sample has no .sk form).
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return;
  const bot = await t.connect("ExtItemBot");
  try {
    await t.passTicks(20);
    const mark = bot.messages.length;
    bot.chat("/extitems");
    await bot.waitNew(mark, "ext-bare=stone_pickaxex1");
    await bot.waitNew(mark, "ext-air=airx0");
  } finally {
    bot.disconnect();
  }
});
