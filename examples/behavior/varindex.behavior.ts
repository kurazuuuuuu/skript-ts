import { defineBehavior } from "../../src/behavior.js";

// varindex.ts (ext-varindex): multi-level variable indices.
// Core language, identical expectations under BOTH runtimes:
//   /skillset mining 42  -> "skillset=42"   ({skillxp::%player%::%skill%}, player segment keys by UUID in the engine)
//   /skillread mining    -> "skill=42"
//   /skilladd mining 8   -> "skilladded=50"
//   /skilldel mining     -> "skillafterdel=<none>"
//   /visetup             -> "visetup done"  ({vindex::"a"::"b"}="AB", {vindex::"a"::"c"}="AC", {vindex::"d"}="D")
//   /viread A B          -> "vi=AB" (segments are case-insensitive: read back via "A"/"B")
//   /viread a c          -> "vi=AC";  /viread1 d -> "vi1=D"
//   /visize              -> "visize=1" + "vi entry d=D" ({*} sees direct scalar children only, probed)
//   /vifn                -> "vifn=fnval"     (multi-level local handle inside a function frame)
//   /videlone            -> "videl done", then /viread a b -> "vi=<none>", /viread a c -> "vi=AC"
//   /viclear             -> "vicleared size=0"     (delete {vindex::*} clears every segment depth)
export default defineBehavior(async (t) => {
  const bot = await t.connect("VarIndexBot");
  // Send a command and wait for its replies. Only messages newer than the
  // command count: the same text may have arrived before, and
  // waitForMessage would take that for the answer.
  const ask = async (command: string, ...replies: string[]): Promise<void> => {
    await t.passTicks(12); // pace commands (Paper command-spam kick)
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
    await t.passTicks(20);

    await ask("/skillset mining 42", "skillset=42");
    await ask("/skillread mining", "skill=42");
    await ask("/skillread Mining", "skill=42");
    await ask("/skilladd mining 8", "skilladded=50");
    await ask("/skilldel mining", "skillafterdel=<none>");

    await ask("/visetup", "visetup done");
    await ask("/viread A B", "vi=AB");
    await ask("/viread a c", "vi=AC");
    await ask("/viread1 d", "vi1=D");
    await ask("/visize", "visize=1", "vi entry d=D");
    await ask("/vifn", "vifn=fnval");
    await ask("/videlone", "videl done");
    await ask("/viread a b", "vi=<none>");
    await ask("/viread a c", "vi=AC");
    await ask("/viclear", "vicleared size=0");
  } finally {
    bot.disconnect();
  }
});
