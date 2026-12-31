import { type BehaviorBot, defineBehavior } from "../../src/behavior.js";
import { ask, count, Data, expect, until } from "./entity-data.js";

/**
 * Interaction entities (examples/interactions.ts), with the same
 * expectations in both modes.
 */

const RIGHT = "You read the notices.";
const LEFT = "You knock on the board, IntBot.";

/** Everything the script says about a click, up to the answer of a command sent after it. */
async function answers(bot: BehaviorBot, click: () => Promise<void>): Promise<string[]> {
  const mark = bot.messages.length;
  await click();
  const deadline = Date.now() + 15_000;
  while (!bot.messages.slice(mark).some((m) => m === RIGHT || m === LEFT)) {
    if (Date.now() >= deadline) throw new Error("no answer to the click");
    await new Promise((r) => setTimeout(r, 25));
  }
  await count(bot, "@s"); // a second answer would be here by now
  return bot.messages.slice(mark).filter((m) => m === RIGHT || m === LEFT);
}

export default defineBehavior(async (t) => {
  const bot = await t.connect("IntBot");
  try {
    await t.console("op IntBot");
    await t.console("gamemode creative IntBot");
    await t.console("execute in minecraft:overworld run tp IntBot 740.5 -60 700.5 0 0");
    await until("the bot is there", async () => bot.blockNameAt(740, -61, 700) !== null);
    await t.console("fill 730 -61 690 750 -61 710 stone");
    await t.console("fill 730 -60 690 750 -56 710 air");
    await t.console("kill @e[type=!player,distance=..60,x=740,y=-60,z=700]");

    await ask(bot, "/intboard", /^intboard: interaction$/);
    let box = await Data.of(bot, "int-board");
    expect("place", box.numbers("Pos"), [740.5, -60, 702.5]);
    expect("size", [...box.numbers("width"), ...box.numbers("height")], [1.5, 2]);
    expect("responsive", box.raw("response"), "1b");
    expect("not saved", box.raw("Bukkit.persist"), "0b");
    let text = await Data.of(bot, "int-text");
    expect("glowing", text.raw("Glowing"), "1b");
    expect("glow color", text.numbers("glow_color_override"), [0xff8800]);

    // -- One click, one answer. --
    expect("right click", await answers(bot, () => bot.activateEntityByName("interaction")), [
      RIGHT,
    ]);
    expect("left click", await answers(bot, () => bot.attackEntityByName("interaction")), [LEFT]);

    await ask(bot, "/intchange", /^intchange: done$/);
    box = await Data.of(bot, "int-board");
    expect("new size", [...box.numbers("width"), ...box.numbers("height")], [3, 2]);
    expect("not responsive", box.raw("response"), "0b");
    text = await Data.of(bot, "int-text");
    expect("no glow", await count(bot, "@e[tag=int-text,nbt={Glowing:1b}]"), 0);
    expect("no glow color", text.numbers("glow_color_override"), [-1]);
    expect("still clickable", await answers(bot, () => bot.activateEntityByName("interaction")), [
      RIGHT,
    ]);

    await ask(bot, "/intedges", /^intedges: done$/);
    box = await Data.of(bot, "int-board");
    expect("kept width, least height", [...box.numbers("width"), ...box.numbers("height")], [3, 0]);
    expect("tagged through a list", await count(bot, "@e[tag=int-list]"), 1);
    expect("villager left alone", await count(bot, "@e[type=villager,distance=..20]"), 1);
    expect("villager untagged", await count(bot, "@e[tag=int-villager]"), 0);

    expect("clear", await ask(bot, "/intclear", /^intclear: (gone|left)$/), "intclear: gone");
  } finally {
    await t.console("kill @e[type=villager,x=740,y=-60,z=700,distance=..60]");
    await t.console("kill @e[type=interaction]");
    await t.console("kill @e[tag=int-text]");
    await t.console("deop IntBot");
    bot.disconnect();
  }
});
