import { defineBehavior } from "../../src/behavior.js";

// enderchest.ts: reading, changing and opening the ender chest of a
// player, with the same answers under both runtimes.
export default defineBehavior(async (t) => {
  const bot = await t.connect("ChestBot");
  /** Run a command and return its answers up to "<command>: done". */
  const ask = async (command: string): Promise<string> => {
    const mark = bot.messages.length;
    const fresh = (): readonly string[] => bot.messages.slice(mark);
    await t.sleep(600); // pace commands (Paper command-spam kick)
    bot.chat(`/${command}`);
    for (let i = 0; i < 80 && !fresh().includes(`${command}: done`); i++) await t.sleep(100);
    if (!fresh().includes(`${command}: done`)) throw new Error(`no answer to /${command}`);
    return fresh()
      .filter((m) => /^(diamonds|in it|slot|worn|edit)/.test(m))
      .join(" | ");
  };
  const expect = async (command: string, want: string): Promise<void> => {
    const got = await ask(command);
    if (got !== want) throw new Error(`/${command}: expected ${want}, got ${got}`);
  };
  try {
    await t.console("clear ChestBot");
    for (let slot = 0; slot < 27; slot++) {
      await t.console(`item replace entity ChestBot enderchest.${slot} with air`);
    }
    await expect("ecstat", "diamonds in the chest: 0 | slot 4: air");
    await t.console("item replace entity ChestBot enderchest.4 with diamond 5");
    await t.console("item replace entity ChestBot enderchest.6 with coal");
    await t.console("item replace entity ChestBot enderchest.9 with diamond 5");
    await expect(
      "ecstat",
      "diamonds in the chest: 10 | in it: 5 diamond | in it: 1 coal | in it: 5 diamond | slot 4: diamond",
    );
    await expect(
      "ecedit",
      "edit: diamond to 9 gold ingot | edit: diamond to 5 diamond | edit: emerald to 1 emerald",
    );
    await t.console("item replace entity ChestBot enderchest.4 with diamond 5");
    await t.console("item replace entity ChestBot enderchest.6 with coal");
    await t.console("item replace entity ChestBot enderchest.12 with air");
    await ask("ectake");
    await expect(
      "ecstat",
      "diamonds in the chest: 0 | in it: 2 emerald | in it: 1 coal | in it: 1 stick | slot 4: air",
    );

    await expect("ecloot", "slot count in a list: 0");

    bot.chat("/ecopen");
    await bot.waitForWindow();
    const last = bot.windowSlotItem(26);
    if (last?.name !== "stick") throw new Error(`the open chest shows ${JSON.stringify(last)}`);
    bot.closeWindow();

    await t.console("item replace entity ChestBot armor.head with iron_helmet");
    await t.console("item replace entity ChestBot weapon.offhand with shield");
    await t.console("item replace entity ChestBot hotbar.2 with stone");
    await expect("ecworn", "worn: stone | worn: iron helmet | worn: shield");
  } finally {
    bot.disconnect();
  }
});
