import { type BehaviorBot, defineBehavior } from "../../src/behavior.js";

/**
 * An NPC and its conversation (examples/npc.ts, engine-only). That an old
 * conversation says nothing more is checked with a newer one: it takes at
 * least as long, so the old lines would be among its own.
 */

const HELLO = (name: string): string[] => [
  `Baker: Good morning, ${name}!`,
  "Baker: The bread is still warm.",
  "Baker: Would you like some?",
  "[Yes, please]  [No, thanks]",
];
const HERE = ["Baker: Here you are.", "Baker: Enjoy!"];
const AGAIN = ["Baker: One loaf each, I am afraid."];

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return;

  const said = (bot: BehaviorBot, from: number): string[] =>
    bot.messages.slice(from).filter((m) => /^(Baker: |\[Yes)/.test(m));
  /** Do something, and expect exactly these lines from the NPC. */
  const expect = async (
    what: string,
    bot: BehaviorBot,
    lines: readonly string[],
    act: () => unknown,
  ): Promise<void> => {
    const from = bot.messages.length;
    await act();
    const deadline = Date.now() + 15_000;
    while (said(bot, from).at(-1) !== lines.at(-1) && Date.now() < deadline) await t.sleep(25);
    const got = said(bot, from);
    if (JSON.stringify(got) !== JSON.stringify(lines)) {
      throw new Error(`${what}: got ${JSON.stringify(got)}, not ${JSON.stringify(lines)}`);
    }
  };
  const click = (bot: BehaviorBot): Promise<void> => bot.activateEntityByName("mannequin");
  /** Press the newest choice with this text. */
  const choice = (bot: BehaviorBot, text: string): string => {
    const button = bot
      .chatButtons()
      .filter((b) => b.text === text)
      .at(-1);
    if (button === undefined) throw new Error(`no choice "${text}"`);
    return button.id;
  };
  const visit = async (name: string): Promise<BehaviorBot> => {
    const bot = await t.connect(name);
    await t.console(`gamemode creative ${name}`);
    await t.console(`execute in minecraft:overworld run tp ${name} -300.5 -60 297.5 0 0`);
    return bot;
  };

  const ann = await visit("NpcAnn");
  let ben: BehaviorBot | undefined;
  let back: BehaviorBot | undefined;
  try {
    await t.console(
      `item replace entity NpcAnn weapon.mainhand with name_tag[custom_name="Mallory"]`,
    );
    await expect("a click", ann, HELLO("NpcAnn"), () => click(ann));
    await t.console("item replace entity NpcAnn weapon.mainhand with air");
    await t.console(
      `execute if entity @e[type=mannequin,name=Baker] run tellraw NpcAnn "the name is the same"`,
    );
    await ann.waitForMessage("the name is the same");

    // A new click starts over. The choices of the conversation before are
    // still in the chat, but they no longer count.
    const old = choice(ann, "[Yes, please]");
    await expect("starting over", ann, [HELLO("NpcAnn")[0]!, ...HELLO("NpcAnn")], async () => {
      const from = ann.messages.length;
      await click(ann);
      while (said(ann, from).length === 0) await t.sleep(25);
      ann.pressChatButton(old);
      await t.sleep(100); // clicks of one tick count as one
      await click(ann);
    });

    /** The server has moved her; a click from before would be from too far. */
    const isBack = (): Promise<unknown> =>
      t.waitUntil(
        "NpcAnn is back",
        () => ann.position().z,
        (z) => z > 297,
      );
    // Whoever walked away has to come back and ask again.
    await expect("a choice from too far", ann, HELLO("NpcAnn"), async () => {
      await t.console("tp NpcAnn -300.5 -60 280.5");
      await t.waitUntil(
        "NpcAnn is far away",
        () => ann.position().z,
        (z) => z < 285,
      );
      ann.pressChatButton(choice(ann, "[Yes, please]"));
      await t.console("tp NpcAnn -300.5 -60 297.5 0 0");
      await isBack();
      await click(ann);
    });

    // The baker turns to whoever is near, and back once nobody is.
    const faces = async (what: string, yaw: number): Promise<void> => {
      const seen = `the baker turned ${what}`;
      const deadline = Date.now() + 10_000;
      while (!ann.messages.includes(seen)) {
        if (Date.now() >= deadline) throw new Error(`the baker must turn ${what}`);
        await t.console(
          `execute if entity @e[type=mannequin,name=Baker,y_rotation=${yaw - 1}..${yaw + 1}] run tellraw NpcAnn "${seen}"`,
        );
      }
    };
    await t.console("tp NpcAnn -297.5 -60 300.5");
    await faces("east", -90);
    await t.console("tp NpcAnn -300.5 -60 280.5");
    await faces("back", 180);
    await t.console("tp NpcAnn -300.5 -60 297.5 0 0");
    await isBack();

    // "No" ends it; the next click finds nothing changed.
    await expect("after a no", ann, HELLO("NpcAnn"), async () => {
      ann.pressChatButton(choice(ann, "[No, thanks]"));
      await click(ann);
    });

    // A choice waits for a body that comes back. ("Yes" runs its
    // statements once, and opens another node from now on.)
    await t.console("kill @e[type=mannequin,name=Baker]");
    while (ann.countEntities("mannequin") > 0) await t.sleep(25);
    while (ann.countEntities("mannequin") === 0) await t.sleep(25);
    const yes = choice(ann, "[Yes, please]");
    await expect("a yes", ann, HERE, () => {
      ann.pressChatButton(yes);
      ann.pressChatButton(yes);
    });
    await ann.expectInventoryItem("bread");
    await expect("the next visit", ann, AGAIN, () => click(ann));

    // Everybody has a conversation of their own.
    ben = await visit("NpcBen");
    const other = ben;
    await expect("another player", other, HELLO("NpcBen"), async () => {
      await click(other);
      await expect("meanwhile", ann, AGAIN, () => click(ann));
    });

    /** Start a conversation, end it after the first line, and see that no other follows. */
    const cut = async (what: string, end: () => Promise<BehaviorBot>): Promise<BehaviorBot> => {
      await expect(what, other, HELLO("NpcBen").slice(0, 1), () => click(other));
      const spoke = Date.now();
      const mark = other.messages.length;
      const after = await end();
      await t.sleep(spoke + 2500 - Date.now()); // the lines are a second apart
      const more = [...said(other, mark), ...(after === other ? [] : said(after, 0))];
      if (more.length > 0) throw new Error(`${what}: it goes on with ${JSON.stringify(more)}`);
      return after;
    };

    // Without a body nobody speaks.
    await cut("a kill", async () => {
      await t.console("kill @e[type=mannequin,name=Baker]");
      return other;
    });
    while (other.countEntities("mannequin") !== 1) await t.sleep(25);

    // A reload ends the conversation, and leaves one body.
    await t.console("op NpcBen");
    await cut("a reload", async () => {
      const from = other.messages.length;
      other.chat("/skript-ts reload");
      while (!other.messages.slice(from).some((m) => /reloaded/i.test(m))) await t.sleep(25);
      return other;
    });
    if (other.countEntities("mannequin") !== 1) throw new Error("a reload must leave one body");
    await expect("after a reload", other, HELLO("NpcBen"), () => click(other));

    // So does leaving the server.
    back = await cut("leaving", async () => {
      other.disconnect();
      return visit("NpcBen");
    });
  } finally {
    ann.disconnect();
    ben?.disconnect();
    back?.disconnect();
    await t.console("deop NpcBen");
  }
});
