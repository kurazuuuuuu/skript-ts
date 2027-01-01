import { defineBehavior } from "../../src/behavior.js";

// clicks.ts: cancelling a right click, probed against the real Skript
// 2.17.1 with packets of both hands. Runs under both runtimes.
//
// - The off hand's event comes in the same tick as the main hand's. It
//   runs no handler again, but follows the first one's cancellation.
// - An off-hand click alone runs the handlers as well.
// - A click into the air can be cancelled.
export default defineBehavior(async (t) => {
  const bot = await t.connect("ClickBot");
  const say = async (mark: number, expected: string): Promise<void> => {
    for (let i = 0; i < 50 && !bot.messages.slice(mark).includes(expected); i++) await t.sleep(100);
    await t.sleep(300);
    const heard = bot.messages.slice(mark).filter((m) => m === expected).length;
    if (heard !== 1) {
      const fresh = bot.messages.slice(mark).join(" | ") || "(none)";
      throw new Error(`expected "${expected}" once, got ${heard}; messages: ${fresh}`);
    }
  };
  const hold = async (main: string, off: string): Promise<void> => {
    await t.console(`item replace entity ClickBot weapon.mainhand with ${main}`);
    await t.console(`item replace entity ClickBot weapon.offhand with ${off}`);
  };
  /** Whether the console finds something: `execute if ... run say`. */
  const holds = async (condition: string, what: string): Promise<void> => {
    await bot.sync(); // a console command can overtake the click before it
    const mark = bot.messages.length;
    await t.console(`execute if ${condition} run tellraw ClickBot "checked"`);
    for (let i = 0; i < 30 && !bot.messages.slice(mark).includes("checked"); i++) {
      await t.sleep(100);
    }
    if (!bot.messages.slice(mark).includes("checked")) throw new Error(`not so: ${what}`);
  };
  try {
    await t.sleep(1000);
    await t.console("gamemode survival ClickBot");
    await t.console("clear ClickBot");
    await t.console("tp ClickBot 640.5 -60 640.5 0 0");
    await t.sleep(800);
    await t.console("fill 636 -60 636 645 -56 645 air");
    await t.console("setblock 640 -60 642 dark_oak_log");
    await t.console("setblock 641 -60 642 oak_log");
    await t.console(
      'summon armor_stand 639.5 -60 642.5 {NoGravity:1b,ShowArms:1b,Tags:["protected"]}',
    );
    await t.sleep(500);
    const log = { x: 640, y: -60, z: 642 };

    // The hole this closes: an axe in the off hand.
    await hold("air", "stone_axe");
    let mark = bot.messages.length;
    await bot.rightClick(log, ["main", "off"]);
    await say(mark, "protected log, item <none>");
    await holds("block 640 -60 642 dark_oak_log", "the log keeps its bark (both hands)");
    mark = bot.messages.length;
    await bot.rightClick(log, ["off"]);
    await say(mark, "protected log, item stone axe");
    await holds("block 640 -60 642 dark_oak_log", "the log keeps its bark (off hand)");
    // The packets do strip a log that nobody protects.
    await bot.rightClick({ x: 641, y: -60, z: 642 }, ["main", "off"]);
    await holds("block 641 -60 642 stripped_oak_log", "an unprotected log loses its bark");

    // Armor stands are clicked through a server event of their own.
    await hold("iron_helmet", "air");
    mark = bot.messages.length;
    await bot.rightClick({ entity: "armor_stand" }, ["main"]);
    await say(mark, "protected armor stand");
    await holds(
      "entity @e[type=armor_stand,tag=protected] unless items entity @e[type=armor_stand,tag=protected] armor.head *",
      "the armor stand stays bare",
    );

    // Into the air: Skript runs the handlers, and the cancel counts.
    await hold("ender_pearl", "air");
    mark = bot.messages.length;
    await bot.rightClick("air", ["main"]);
    await say(mark, "no pearls, block <none>");
    await holds("items entity ClickBot weapon.mainhand ender_pearl", "the pearl was not thrown");
  } finally {
    await t.console("kill @e[type=armor_stand,tag=protected]");
    bot.disconnect();
  }
});
