import { type BehaviorBot, type ChatButton, defineBehavior } from "../../src/behavior.js";

/**
 * Choices in the chat (examples/choices.ts, engine-only). Clicks that must
 * do nothing are followed by one that does something: the server takes a
 * player's clicks in order, so the dead ones have been handled by then.
 */
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return;

  const until = async (what: string, done: () => boolean): Promise<void> => {
    const deadline = Date.now() + 15_000;
    while (!done()) {
      if (Date.now() >= deadline) throw new Error(`timed out waiting for ${what}`);
      await t.sleep(25);
    }
  };
  /** The labels that a command or a click brings. */
  const offered = async (
    bot: BehaviorBot,
    count: number,
    act: () => void,
  ): Promise<ChatButton[]> => {
    const from = bot.chatButtons().length;
    act();
    await until(`${count} choices`, () => bot.chatButtons().length >= from + count);
    return bot.chatButtons().slice(from);
  };
  const ask = (bot: BehaviorBot): Promise<ChatButton[]> =>
    offered(bot, 3, () => bot.chat("/chask"));
  /** Click `dead`, then a fresh choice: only the fresh one may be answered. */
  const nothing = async (what: string, bot: BehaviorBot, dead: readonly string[]) => {
    const fresh = await offered(bot, 2, () => bot.chat("/chquick"));
    const from = bot.messages.length;
    for (const id of dead) bot.pressChatButton(id);
    bot.pressChatButton(idOf(fresh, "[Grab it]"));
    await until(`the answer after ${what}`, () =>
      bot.messages.slice(from).includes("quick: grabbed"),
    );
    same(what, answers(bot, from), ["quick: grabbed"]);
  };
  const press = async (bot: BehaviorBot, id: string, answer: string): Promise<void> => {
    const from = bot.messages.length;
    bot.pressChatButton(id);
    await until(answer, () => bot.messages.slice(from).includes(answer));
  };

  const bot = await t.connect("ChoiceBot");
  let other: BehaviorBot | undefined;
  let back: BehaviorBot | undefined;
  try {
    // One line with every label, and one answer per offer.
    const first = await ask(bot);
    same("labels", texts(first), ["[I will]", "[Why me?]", "[Not today]"]);
    await until("the line", () => bot.messages.includes("[I will]  [Why me?]  [Not today]"));
    await press(bot, idOf(first, "[I will]"), "elder: accept");
    await nothing(
      "a second click",
      bot,
      first.map((b) => b.id),
    );

    // A newer offer ends the older one; a handler may offer the same id.
    const old = await ask(bot);
    const second = await ask(bot);
    await nothing(
      "older choices",
      bot,
      old.map((b) => b.id),
    );
    const next = await offered(bot, 2, () => bot.pressChatButton(idOf(second, "[Why me?]")));
    same("next labels", texts(next), ["[Fine]", "[No]"]);
    await nothing(
      "the question before",
      bot,
      second.map((b) => b.id),
    );

    // Another player, and ids that were never offered.
    other = await t.connect("OtherBot");
    const mine = next.map((b) => b.id);
    await nothing("another player's choices", other, mine);
    const made = idOf(next, "[No]").replace(/decline$/, "");
    await nothing("made-up ids", bot, [
      `${made}why`,
      `${made}accept/`,
      made,
      "skript-ts:choice/",
      "skript-ts:accept",
      idOf(next, "[No]").replace("skript-ts:", "minecraft:"),
    ]);
    await press(bot, idOf(next, "[No]"), "elder: decline");

    // Time: these end after a second.
    const quick = await offered(bot, 2, () => bot.chat("/chquick"));
    same("no label without a value", texts(quick), ["[Grab it]", "[Leave, ChoiceBot]"]);
    await t.realSleep(1_100); // by the clock
    const late = bot.messages.length;
    bot.pressChatButton(idOf(quick, "[Grab it]"));
    await press(bot, idOf(await ask(bot), "[I will]"), "elder: accept");
    same("late", answers(bot, late), ["elder: accept"]);

    // So does a reload.
    const before = await ask(bot);
    await t.console("op ChoiceBot");
    const reload = bot.messages.length;
    bot.chat("/skript-ts reload");
    await until("the reload", () => bot.messages.slice(reload).some((m) => /reloaded/i.test(m)));
    await nothing(
      "choices from before a reload",
      bot,
      before.map((b) => b.id),
    );

    // Leaving the server, too.
    const left = await ask(bot);
    bot.disconnect();
    await until("the bot to leave", () => other!.messages.some((m) => /^ChoiceBot left/.test(m)));
    back = await t.connect("ChoiceBot");
    await nothing(
      "choices from before leaving",
      back,
      left.map((b) => b.id),
    );
  } finally {
    bot.disconnect();
    other?.disconnect();
    back?.disconnect();
  }
});

const texts = (buttons: readonly ChatButton[]): string[] => buttons.map((b) => b.text);

function idOf(buttons: readonly ChatButton[], text: string): string {
  const button = buttons.find((b) => b.text === text);
  if (button === undefined) throw new Error(`no choice "${text}" among ${texts(buttons).join()}`);
  return button.id;
}

const answers = (bot: BehaviorBot, from: number): string[] =>
  bot.messages.slice(from).filter((m) => /^(elder|quick): /.test(m));

function same(what: string, actual: readonly string[], expected: readonly string[]): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${what}: got ${JSON.stringify(actual)}, not ${JSON.stringify(expected)}`);
  }
}
