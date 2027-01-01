import { defineBehavior } from "../../src/behavior.js";

// Boss bars and inventories as texts, in both runtimes (see
// examples/handletexts.ts).
export default defineBehavior(async (t) => {
  const bot = await t.connect("HandleBot");
  const expectSaid = async (command: string, want: string[]): Promise<void> => {
    const mark = bot.messages.length;
    bot.chat(command);
    const said = (): string[] =>
      bot.messages.slice(mark).flatMap((line) => /^ht (.*)$/.exec(line)?.[1] ?? []);
    for (let i = 0; i < 100 && said().length < want.length; i++) await t.sleep(50);
    if (said().join("\n") !== want.join("\n")) {
      throw new Error(`expected\n${want.join("\n")}\nbut it said\n${said().join("\n")}`);
    }
  };

  try {
    // Once any suite has made an operator, only operators may click near the spawn.
    await t.console("op HandleBot");
    await expectSaid("/htbars", [
      "titled: boss bar titled 'Hello'",
      "no title: boss bar",
      "keyed: boss bar with id 'minecraft:handletexts'",
      "keyed titled: boss bar with id 'minecraft:handletexts' titled 'Hello'",
      "name: Hello",
      "missing title: none",
      "missing key: none",
    ]);
    await expectSaid("/htboxes", [
      "own: inventory of HandleBot",
      "own type: crafting table inventory",
      "ender chest: inventory of HandleBot",
      "chest: inventory of <none>",
      "open: inventory of <none>",
      "open name: Box",
    ]);
    const pos = bot.position();
    const [x, y, z] = [Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z)];
    const place = (oz: number): string => `at ${x + 2.5}, ${y + 0.5}, ${oz + 0.5} in world 'world'`;
    /** What the click opens; whatever was open before is closed first. */
    const expectOpen = async (
      click: () => Promise<void>,
      holder: string,
      type: string,
    ): Promise<void> => {
      bot.closeWindow();
      await t.sleep(300);
      await click();
      await bot.waitForWindow();
      await expectSaid("/htopen", [`block: inventory of ${holder}`, `block type: ${type}`]);
    };
    const clickBlock = (): Promise<void> => bot.activateBlockAt(x + 2, y, z);
    for (const [block, holder, type] of [
      ["brewing_stand", `'brewing stand' ${place(z)}`, "brewing stand inventory"],
      ["anvil", `'anvil' ${place(z)}`, "anvil inventory"],
      ["crafting_table", "HandleBot", "workbench inventory"],
      ["chest", `'chest' ${place(z)}`, "chest inventory"],
    ] as const) {
      await t.console(`setblock ${x + 2} ${y} ${z} ${block}`);
      await expectOpen(clickBlock, holder, type);
    }
    // Two chests side by side: the place of the one that holds the first rows.
    await t.console(`setblock ${x + 2} ${y} ${z} chest[type=left,facing=west]`);
    await t.console(`setblock ${x + 2} ${y} ${z - 1} chest[type=right,facing=west]`);
    await expectOpen(clickBlock, `'chest' ${place(z - 1)}`, "chest inventory");
    await t.console(`setblock ${x + 2} ${y} ${z} air`);
    await t.console(`setblock ${x + 2} ${y} ${z - 1} air`);
    await t.console(`summon chest_minecart ${x + 1} ${y} ${z}`);
    await expectOpen(
      () => bot.rightClick({ entity: "chest_minecart" }, ["main"]),
      "minecart",
      "chest inventory",
    );
  } finally {
    bot.disconnect();
  }
});
