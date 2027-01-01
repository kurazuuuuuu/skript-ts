import { defineBehavior } from "../../src/behavior.js";

// sidebar.ts is engine-only (Skript core has no sidebar /
// scoreboard-objective syntax), so under Skript mode there is
// nothing to exercise and this test passes without running.
// Under the engine it pins the whole flow through the read-back
// expressions: /sbset sets a sidebar (colored title, four lines
// including a duplicate and an empty line), /sbread reports the
// title, the line count, each line by 1-based position and an
// out-of-range line as <none>, and after /sbclear every
// read-back is empty again.
//
// Why read-back instead of the bot's scoreboard packets:
// mineflayer's scoreboard parsing does not fully handle the
// 1.21 score packets (custom display names on scores), so the
// engine's own read-back expressions are the observation
// channel — the same state Sidebars.set stored and rendered
// into the player's Bukkit scoreboard. The bot's chat messages
// are color-stripped by the harness, so the expectations below
// are the plain-text forms.
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only feature; see header comment
  const bot = await t.connect("SidebarBot");
  // Send a command and wait for its replies. Only messages newer than the
  // command count: the same text may have arrived before, and
  // waitForMessage would take that for the answer.
  const ask = async (command: string, ...replies: string[]): Promise<void> => {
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
    await ask("/sbread", "sbread: has=no");
    await ask("/sbset", "sbset: done");
    await ask(
      "/sbread",
      "sbread: has=yes",
      "sbread: title=My Server count=4",
      "sbread: lines=Welcome!||Welcome!|Online: 3",
      "sbread: line9=<none>",
    );
    await ask("/sblit", "sblit: title=<red>Title line=<red>hi");
    await ask("/sbclear", "sbclear: done");
    await ask("/sbread", "sbread: has=no", "sbread: title=<none> count=<none>");
  } finally {
    bot.disconnect();
  }
});
