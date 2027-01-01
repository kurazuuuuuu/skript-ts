import { defineBehavior } from "../../src/behavior.js";

// fishingprio.ts: the fishing sub-events and the generic
// state-change event share priority slots (issue #224). A
// cast cancelled at "low" still runs the state-change
// handler in the same slot, and no later slot runs. The
// same expectations run under both runtimes; under Skript
// this pins what the original does with the two events.
export default defineBehavior(async (t) => {
  const bot = await t.connect("FishPrioBot");
  try {
    await t.sleep(1000); // let the join sequence settle
    await t.console("clear FishPrioBot");
    await t.console("give FishPrioBot fishing_rod 1");
    await bot.equipItem("fishing_rod");
    await t.sleep(500);
    const mark = bot.messages.length;
    bot.activateItem();
    await t.sleep(2500);
    bot.deactivateItem();
    const said = bot.messages.slice(mark);
    const want = ["[fishprio] cast-low", "[fishprio] state-low fishing line cast"];
    for (const line of want) {
      if (!said.includes(line)) {
        throw new Error(`missing "${line}"; fresh messages: ${said.join(" | ") || "(none)"}`);
      }
    }
    if (said.some((m) => m.startsWith("[fishprio] state-normal"))) {
      throw new Error(
        `the later slot ran after the cancel: ${said.filter((m) => m.startsWith("[fishprio]")).join(" | ")}`,
      );
    }
  } finally {
    bot.disconnect();
  }
});
