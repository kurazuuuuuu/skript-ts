import { defineBehavior } from "../../src/behavior.js";

// varhandles.ts (feedback E6 / E7): typed variable handles.
// The bot's balance lives behind playerVar("balance") and a
// localHandle("bonus") scratch variable inside the applyBonus
// function. All constructs are core language, so this test
// exercises the feature under BOTH runtimes — the emitted .sk
// under Skript and the IR under the engine — with identical
// expectations:
//   join            -> "balance=100" (set on join via the handle)
//   /balance        -> "balance=100" (read via the handle)
//   /earn 50        -> "balance=150" (add via the handle)
//   /spend 30       -> "balance=120" (remove via the handle)
//   /balance        -> "balance=120"
//   /bonus          -> "bonus=115" (localHandle inside a function)
//   /clearbalance   -> "balance=<none>" (delete via the handle)
export default defineBehavior(async (t) => {
  const bot = await t.connect("VarHandleBot");
  // Send a command and wait for its replies. Only messages newer than the
  // command count: the same text may have arrived before, and
  // waitForMessage would take that for the answer.
  const ask = async (command: string, ...replies: string[]): Promise<void> => {
    await t.sleep(600); // pace commands (Paper command-spam kick)
    const from = bot.messages.length;
    bot.chat(command);
    for (const reply of replies) {
      const deadline = Date.now() + 15_000;
      while (!bot.messages.slice(from).includes(reply)) {
        if (Date.now() >= deadline) {
          const fresh = bot.messages.slice(from).join(" | ") || "(none)";
          throw new Error(`no "${reply}" after ${command}; fresh messages: ${fresh}`);
        }
        await t.sleep(50);
      }
    }
  };
  try {
    await t.sleep(1000); // let the join sequence settle

    await bot.waitForMessage("balance=100");
    await ask("/balance", "balance=100");
    await ask("/earn 50", "balance=150");
    await ask("/spend 30", "balance=120");
    await ask("/balance", "balance=120");
    await ask("/bonus", "bonus=115");
    await ask("/clearbalance", "balance=<none>");
  } finally {
    bot.disconnect();
  }
});
