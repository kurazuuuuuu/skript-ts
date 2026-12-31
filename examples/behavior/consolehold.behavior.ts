import { defineBehavior } from "../../src/behavior.js";

// The order in which console commands issued by a command() body
// take effect, seen by the player who typed it. Both runtimes.
export default defineBehavior(async (t) => {
  const bot = await t.connect("ConsoleHoldBot");
  try {
    const expectOrder = async (command: string, ...expected: string[]): Promise<void> => {
      const mark = bot.messages.length;
      bot.chat(command);
      for (const text of expected) await bot.waitForMessage(text);
      const seen = bot.messages.slice(mark).filter((m) => m.startsWith("[hold]"));
      if (seen.join() !== expected.join()) {
        throw new Error(`${command}: expected ${expected.join()}; saw ${seen.join()}`);
      }
    };
    // Held back until the wait; in place after it.
    await expectOrder(
      "/holdwait",
      "[hold] script 1",
      "[hold] console 1",
      "[hold] console 2",
      "[hold] script 2",
    );
    // Held back until the body ends.
    await expectOrder("/holdend", "[hold] script 3", "[hold] console 3");
  } finally {
    bot.disconnect();
  }
});
