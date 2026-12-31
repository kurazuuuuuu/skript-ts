import { type BehaviorBot, defineBehavior } from "../../src/behavior.js";

/**
 * Display entities (examples/displays.ts), with the same expectations in
 * both modes. What a display carries is read with the vanilla /data and
 * /execute commands, so the server itself says what the script did.
 */

/** Run a command and return the first message after it that matches. */
async function ask(bot: BehaviorBot, command: string, answer: RegExp): Promise<string> {
  const mark = bot.messages.length;
  bot.chat(command);
  const deadline = Date.now() + 15_000;
  for (;;) {
    const fresh = bot.messages.slice(mark);
    const hit = fresh.find((m) => answer.test(m));
    if (hit !== undefined) return hit;
    if (Date.now() >= deadline) {
      throw new Error(`no answer to ${command} like ${answer}; got: ${fresh.join(" | ")}`);
    }
    await new Promise((r) => setTimeout(r, 25));
  }
}

/** How many entities a selector finds. */
async function count(bot: BehaviorBot, selector: string): Promise<number> {
  const command = `/execute if entity ${selector}`;
  const answer = await ask(bot, command, /^Test (passed\W+count: \d+|failed)/i);
  return Number(/\d+/.exec(answer)?.[0] ?? 0);
}

async function until(what: string, done: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (!(await done())) {
    if (Date.now() >= deadline) throw new Error(`timed out waiting until ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

function expect(what: string, got: unknown, want: unknown): void {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  }
}

/** The data of the one display with a tag. */
class Data {
  private constructor(private readonly text: string) {}

  static async of(bot: BehaviorBot, tag: string, more = ""): Promise<Data> {
    const command = `/data get entity @e[tag=${tag}${more},limit=1]`;
    return new Data(await ask(bot, command, /has the following entity data/));
  }

  /** The raw value of a key, up to the next key. */
  raw(key: string): string {
    const m = new RegExp(`[{ ]${key}: (\\{[^}]*\\}|\\[[^\\]]*\\]|"[^"]*"|[^,}]*)`).exec(this.text);
    if (m === null) throw new Error(`no ${key} in ${this.text}`);
    return m[1]!;
  }

  /** The numbers in a value, rounded to three decimals. */
  numbers(key: string): number[] {
    return (this.raw(key).match(/-?\d+(\.\d+)?(E-?\d+)?/g) ?? []).map(
      (n) => Math.round(Number(n) * 1000) / 1000 + 0,
    );
  }
}

export default defineBehavior(async (t) => {
  const bot = await t.connect("DspBot");
  try {
    await t.console("op DspBot");
    await t.console("gamemode creative DspBot");
    await t.console("execute in minecraft:overworld run tp DspBot 700.5 -60 700.5 0 0");
    await until("the bot is there", async () => bot.blockNameAt(700, -61, 700) !== null);
    // The ground may be a pond, where the guest would sink.
    await t.console("fill 690 -61 690 710 -61 710 stone");
    await t.console("fill 690 -60 690 710 -56 710 air");
    await t.console("kill @e[type=!player,distance=..60,x=700,y=-60,z=700]");

    // -- Every property of a text display. --
    await ask(bot, "/dspsign", /^dspsign: done$/);
    let sign = await Data.of(bot, "dsp-sign");
    expect("place", sign.numbers("Pos"), [700.5, -58, 702.5]);
    expect("direction", sign.numbers("Rotation"), [90, 10]);
    expect("scale", sign.numbers("scale"), [1, 2, 3]);
    expect("translation", sign.numbers("translation"), [0.5, 0, -1]);
    expect("rotation", sign.numbers("left_rotation"), [0, 0.707, 0, 0.707]);
    expect("right rotation", sign.numbers("right_rotation"), [0.271, 0.271, 0, 0.924]);
    expect("brightness", sign.numbers("brightness"), [15, 3]);
    expect("view range", sign.numbers("view_range"), [0.5]);
    expect("shadow radius", sign.numbers("shadow_radius"), [0.75]);
    expect("shadow strength", sign.numbers("shadow_strength"), [0.25]);
    expect("teleport duration", sign.numbers("teleport_duration"), [5]);
    expect("background", sign.numbers("background"), [0x280a141e]);
    expect("opacity", sign.numbers("text_opacity"), [128 - 256]);
    expect("line width", sign.numbers("line_width"), [100]);
    expect("billboard", sign.raw("billboard"), '"center"');
    expect("alignment", sign.raw("alignment"), '"left"');
    expect("text shadow", sign.raw("shadow"), "1b");
    expect("see through", sign.raw("see_through"), "1b");
    expect("not saved", sign.raw("Bukkit.persist"), "0b");

    // -- A group: one statement for all, and each takes what it has. --
    await ask(bot, "/dspmodels", /^dspmodels: done$/);
    const before = bot.messages.length;
    await ask(bot, "/dsptypes", /^dsptypes: done$/);
    const types = bot.messages.slice(before);
    expect(
      "names and types",
      types.filter((m) => m.startsWith("dsptypes: ")),
      [
        "dsptypes: display, display",
        "dsptypes: same as an item display",
        "dsptypes: compared as text",
        "dsptypes: done",
      ],
    );
    const block = ",type=block_display";
    const itemDisplay = ",type=item_display";
    let stair = await Data.of(bot, "dsp-model", block);
    expect(
      "block",
      (stair.raw("block_state").match(/oak_stairs|facing: "\w+"|half: "\w+"/g) ?? []).sort(),
      ['facing: "east"', 'half: "top"', "oak_stairs"],
    );
    expect("block brightness", stair.numbers("brightness"), [7, 7]);
    let sword = await Data.of(bot, "dsp-model", itemDisplay);
    expect("item", /minecraft:(\w+)/.exec(sword.raw("item"))?.[1], "diamond_sword");
    expect("item transform", sword.raw("item_display"), '"gui"');
    expect("item scale", sword.numbers("scale"), [0.5, 0.5, 0.5]);
    expect("item view range", sword.numbers("view_range"), [2]);

    await t.console("item replace entity DspBot weapon.mainhand with minecraft:emerald");
    await ask(bot, "/dspchange", /^dspchange: Closed$/);
    stair = await Data.of(bot, "dsp-model", block);
    expect("new block", /minecraft:(\w+)/.exec(stair.raw("block_state"))?.[1], "stone");
    expect("block scale", stair.numbers("scale"), [2, 2, 2]);
    sword = await Data.of(bot, "dsp-model", itemDisplay);
    expect("new item", /minecraft:(\w+)/.exec(sword.raw("item"))?.[1], "emerald");
    expect("no brightness", await count(bot, "@e[tag=dsp-model,nbt={brightness:{sky:7}}]"), 0);
    sign = await Data.of(bot, "dsp-sign");
    expect("new text", sign.raw("text"), '"Closed"');
    expect("new background", sign.numbers("background"), [0]);
    expect("no text shadow", sign.raw("shadow"), "0b");
    expect("not see through", sign.raw("see_through"), "0b");
    expect("new alignment", sign.raw("alignment"), '"right"');
    expect("new billboard", sign.raw("billboard"), '"vertical"');
    expect("same scale", sign.numbers("scale"), [1, 2, 3]);

    // -- Animation and a teleport. -90 degrees are kept as 270. --
    const TURNED = [0, 0, 0.707, -0.707];
    await ask(bot, "/dspanimate", /^dspanimate: done$/);
    sign = await Data.of(bot, "dsp-sign");
    expect("animation time", sign.numbers("interpolation_duration"), [20]);
    expect("end scale", sign.numbers("scale"), [4, 4, 4]);
    expect("end rotation", sign.numbers("left_rotation"), TURNED);
    expect("teleport time", sign.numbers("teleport_duration"), [20]);
    expect("new place", sign.numbers("Pos"), [700.5, -57, 702.5]);

    // -- Values that cannot be used, and entities that are no displays. --
    await ask(bot, "/dspedges", /^dspedges: done$/);
    sign = await Data.of(bot, "dsp-sign");
    expect("kept text", sign.raw("text"), '"Closed"');
    expect("kept scale", sign.numbers("scale"), [4, 4, 4]);
    expect("kept rotation", sign.numbers("left_rotation"), TURNED);
    expect("kept view range", sign.numbers("view_range"), [0.5]);
    expect("steepest pitch", sign.numbers("Rotation")[1], 90);
    expect("longest teleport", sign.numbers("teleport_duration"), [59]);
    expect("light limits", sign.numbers("brightness"), [15, 0]);
    expect("least opacity", sign.numbers("text_opacity"), [-128]);
    expect("least line width", sign.numbers("line_width"), [0]);
    expect("least shadow", sign.numbers("shadow_radius"), [0]);
    await ask(bot, "/dspnan", /^dspnan: done$/);
    sign = await Data.of(bot, "dsp-sign");
    expect("finite scale", sign.numbers("scale"), [4, 4, 4]);
    expect("finite pitch", sign.numbers("Rotation")[1], 90);
    expect("finite view range", sign.numbers("view_range"), [0.5]);
    expect("finite shadow", sign.numbers("shadow_radius"), [0]);
    expect("finite shadow strength", sign.numbers("shadow_strength"), [0.25]);
    expect("whole light", sign.numbers("brightness"), [0, 15]);
    expect("whole opacity", sign.numbers("text_opacity"), [0]);
    expect("whole line width", sign.numbers("line_width"), [2147483647]);
    expect("villager left alone", await count(bot, "@e[type=villager,distance=..20]"), 1);
    expect("villager untagged", await count(bot, "@e[tag=dsp-villager]"), 0);
    await t.console("kill @e[type=villager,x=700,y=-60,z=700,distance=..60]");

    // -- Removing by tag. --
    await ask(bot, "/dspclear", /^dspclear: (gone|left)$/).then((m) =>
      expect("clear", m, "dspclear: gone"),
    );
    expect("nothing left", await count(bot, "@e[tag=dsp-model]"), 0);

    // -- A display on a player: it follows, comes off, and goes when they leave. --
    const worn = "@e[type=text_display,distance=..30]";
    const guest = await t.connect("DspGuest");
    try {
      await t.console("tp DspGuest 704.5 -60 704.5");
      await ask(guest, "/dspwear", /^dspwear: done$/);
      // Again: the old one is replaced.
      await ask(guest, "/dspwear", /^dspwear: done$/);
      await until("the guest wears one display", async () => (await count(bot, worn)) === 1);
      const riding = `/execute as ${worn} on vehicle if entity @s[name=DspGuest]`;
      expect("it rides", /passed/.test(await ask(bot, riding, /^Test (passed|failed)/)), true);
      await ask(guest, "/dspstep", /^dspstep: done$/);
      const beside = "@e[type=text_display,x=698.5,y=-60,z=706.5,distance=..3]";
      await until("the display followed", async () => (await count(bot, beside)) === 1);
      expect(
        "it still rides",
        /passed/.test(await ask(bot, riding, /^Test (passed|failed)/)),
        true,
      );
      await ask(guest, "/dsptakeoff", /^dsptakeoff: done$/);
      await t.console("tp DspGuest 704.5 -60 704.5");
      await until(
        "the guest is back",
        async () =>
          (await count(bot, "@a[name=DspGuest,x=704.5,y=-60,z=704.5,distance=..1]")) === 1,
      );
      expect("it stayed", await count(bot, beside), 1);
      await ask(guest, "/dspwear", /^dspwear: done$/);
    } finally {
      guest.disconnect();
    }
    await until("the display left with the guest", async () => (await count(bot, worn)) === 0);

    // -- A sign at a fixed place: there once somebody is, and never twice. --
    await t.console("tp DspBot 4000.5 -60 4002.5");
    const board = "@e[tag=dsp-board]";
    await until("the board is there", async () => (await count(bot, board)) === 1);
    await t.console("kill @e[tag=dsp-board]");
    await until("the board is back", async () => (await count(bot, board)) === 1);
    await t.sleep(1500); // the script looks once a second
    expect("one board", await count(bot, board), 1);
  } finally {
    await t.console("kill @e[type=text_display]");
    await t.console("kill @e[type=block_display]");
    await t.console("kill @e[type=item_display]");
    await t.console("deop DspBot");
    bot.disconnect();
  }
});
