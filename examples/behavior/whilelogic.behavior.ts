import { defineBehavior } from "../../src/behavior.js";

// whilelogic.ts: and / or / not in while heads, with the same number of
// rounds under both runtimes.
export default defineBehavior(async (t) => {
  const bot = await t.connect("WhileBot");
  const expect = async (command: string, want: readonly string[]): Promise<void> => {
    await t.sleep(600); // pace commands (Paper command-spam kick)
    const mark = bot.messages.length;
    const fresh = (): string[] => bot.messages.slice(mark);
    bot.chat(`/${command}`);
    for (let i = 0; i < 80 && !fresh().includes(`${command}: done`); i++) await t.sleep(100);
    const got = fresh().filter((m) => /^(rounds|asked) /.test(m));
    if (got.join("; ") !== want.join("; ")) {
      throw new Error(`/${command}: expected ${want.join("; ")}, got ${got.join("; ")}`);
    }
  };
  try {
    await expect("whilelogic", [
      "rounds and: 4",
      "rounds or: 3",
      "rounds nested: 4",
      "rounds not and: 5",
      "rounds not or: 6",
      "rounds unset: 2",
      "rounds no chance: 5",
      "rounds name: abbb",
    ]);
    // Chains stop at the operand that decides.
    await expect("whileasks", ["asked or 1", "asked and 1", "asked both 1", "asked both 2"]);
  } finally {
    bot.disconnect();
  }
});
