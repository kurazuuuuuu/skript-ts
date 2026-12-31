import { defineBehavior } from "../../src/behavior.js";

// memoryvar.ts (feedback #7): memoryVar()/memoryList() behave
// like variable()/listVar() within the session in both
// runtimes. (That they are never written to the store file —
// Skript's variables.csv, the engine's variables.json — is
// probed on the real Skript 2.17.1 and pinned for the engine by
// VariablesSaveTest; a behavior suite cannot restart the
// server mid-run.)
export default defineBehavior(async (t) => {
  const bot = await t.connect("MemoryBot");
  try {
    await t.sleep(1000); // let the join sequence settle
    bot.chat("/memset");
    await bot.waitForMessage(/memset done/);
    bot.chat("/memget");
    await bot.waitForMessage(/place=spawn count=1 queue=ticket qsize=1 coin=5/);
    bot.chat("/memclear");
    await bot.waitForMessage(/cleared=<none>/);
    bot.chat("/memget");
    await bot.waitForMessage(/place=spawn count=<none> queue=ticket qsize=1 coin=5/);
  } finally {
    bot.disconnect();
  }
});
