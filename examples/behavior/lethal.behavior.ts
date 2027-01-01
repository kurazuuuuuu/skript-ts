import { defineBehavior } from "../../src/behavior.js";

// lethal.ts: which hit kills, after armor, absorption and the time after
// a hit. Engine-only; the amounts are what Paper reports for the event.
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return;
  const bot = await t.connect("LethalBot");
  const hit = async (
    what: string,
    points: string,
    kind: string,
    expected: readonly string[],
  ): Promise<void> => {
    const mark = bot.messages.length;
    const heard = (): string[] =>
      bot.messages.slice(mark).filter((m) => /^(hit for|now|saved$|survived$)/.test(m));
    await t.console(`damage LethalBot ${points} minecraft:${kind}`);
    for (let i = 0; i < 50 && heard().length < expected.length; i++) await t.sleep(100);
    if (heard().join(" | ") !== expected.join(" | ")) {
      throw new Error(
        `${what}: expected [${expected.join(" | ")}], heard [${heard().join(" | ")}]`,
      );
    }
  };
  /** Full health, with nothing on, and past the half second in which a new hit counts less. */
  const fresh = async (...commands: readonly string[]): Promise<void> => {
    await t.console("clear LethalBot");
    await t.console("effect clear LethalBot");
    await t.console("effect give LethalBot instant_health 1 5");
    for (const command of commands) await t.console(command);
    for (let i = 0; i < 50 && bot.health() < 20; i++) await t.sleep(100);
    if (bot.health() !== 20) throw new Error(`not healed: ${bot.health()}`);
    await t.sleep(600);
  };
  try {
    await t.console("difficulty peaceful"); // no mob joins in, and health comes back
    await t.console("gamemode survival LethalBot");
    await fresh();
    await hit("a small hit", "5", "generic", ["hit for 2.5, 2.5 after armor", "survived"]);
    await fresh();
    await hit("all the health", "20", "generic", ["hit for 10, 10 after armor", "saved"]);
    if (bot.health() !== 20) throw new Error(`a stopped hit took health: ${bot.health()}`);
    await fresh();
    await hit("a bit less", "19.5", "generic", ["hit for 9.75, 9.75 after armor", "survived"]);

    // Armor: 25 points kill without it.
    await fresh(
      "item replace entity LethalBot armor.chest with netherite_chestplate",
      "item replace entity LethalBot armor.legs with netherite_leggings",
    );
    await hit("a hit on armor", "25", "mob_attack", ["hit for 12.5, 9.07 after armor", "survived"]);
    await fresh("effect give LethalBot absorption 60 1");
    await hit("absorption", "24", "generic", ["hit for 12, 8 after armor", "survived"]);

    // Shortly after a hit, only what is more than it counts.
    await fresh();
    await hit("a first hit", "10", "generic", ["hit for 5, 5 after armor", "survived"]);
    await hit("a second hit at once", "14", "generic", ["hit for 7, 2 after armor", "survived"]);

    await fresh();
    await hit("a hit that setDamage changes", "2", "generic", [
      "hit for 1, 1 after armor",
      "now 20, 20 after armor",
      "saved",
    ]);
  } finally {
    await t.console("difficulty easy");
    bot.disconnect();
  }
});
