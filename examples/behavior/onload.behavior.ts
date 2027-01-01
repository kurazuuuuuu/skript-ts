import { defineBehavior } from "../../src/behavior.js";

// onload.ts: the handler has run at the start of the server, and runs
// again at a reload. Runs under both runtimes.
export default defineBehavior(async (t) => {
  const bot = await t.connect("LoadBot");
  const stat = async (): Promise<{ loads: number; starts: number; block: string }> => {
    const mark = bot.messages.length;
    bot.chat("/onloadstat");
    for (let i = 0; i < 80; i++) {
      await t.sleep(100);
      for (const message of bot.messages.slice(mark)) {
        const hit = /^onload stat: (\d+) (\d+) (.+)$/.exec(message);
        if (hit) return { loads: Number(hit[1]), starts: Number(hit[2]), block: hit[3]! };
      }
    }
    throw new Error("no answer to /onloadstat");
  };
  try {
    await t.sleep(1000);
    const before = await stat();
    if (before.loads < 1 || before.starts < 1 || before.block !== "gold block") {
      throw new Error(`onLoad did not run at the start: ${JSON.stringify(before)}`);
    }
    const mark = bot.messages.length;
    await t.console(t.mode === "engine" ? "skript-ts reload" : "skript reload onload");
    await t.sleep(1500);
    const news = bot.messages.slice(mark).filter((m) => m.startsWith("onload:"));
    if (news.join(", ") !== "onload: loaded, onload: later") {
      throw new Error(`a reload should run the handler once, got: ${news.join(", ")}`);
    }
    const after = await stat();
    const want = { loads: before.loads + 1, starts: before.starts, block: "gold block" };
    if (JSON.stringify(after) !== JSON.stringify(want)) {
      throw new Error(`expected ${JSON.stringify(want)}, got ${JSON.stringify(after)}`);
    }
  } finally {
    bot.disconnect();
  }
});
