import { defineBehavior } from "../../src/behavior.js";

// The order in which console commands issued by a command() body
// take effect. Both runtimes.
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

    // What the next statement sees of a `give`, for a command typed by a
    // player and on the console.
    const run = {
      player: async (command: string) => bot.chat(`/${command}`),
      console: (command: string) => t.console(command),
    };
    for (const [who, issue] of Object.entries(run)) {
      for (const [command, expected] of [
        ["holdcount", "[hold] command: 0"],
        ["holdcountfn", "[hold] function: 0"],
        ["holdcountwait", "[hold] after a wait: 5"],
      ] as const) {
        await t.console("clear ConsoleHoldBot");
        await t.sleep(600); // pace commands
        const mark = bot.messages.length;
        await issue(command);
        await t.sleep(600);
        const seen = bot.messages.slice(mark).filter((m) => m.startsWith("[hold]"));
        if (seen.join() !== expected) {
          throw new Error(`${command} by the ${who}: expected ${expected}; saw ${seen.join()}`);
        }
      }
    }
  } finally {
    bot.disconnect();
  }
});
