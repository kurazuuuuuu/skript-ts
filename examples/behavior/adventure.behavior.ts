import { type BehaviorBot, defineBehavior } from "../../src/behavior.js";

// adventure.ts from start to end with two players: Ann takes the quest,
// Ben does not, and both fight the beast. On the way Ann leaves and comes
// back, the scripts are reloaded during a fight, and everybody talks to
// the farmer again and again.

const HELLO = ["Zombies trample my field every night.", "Can you help me?"];
const WAITING = (kills: number): string[] => [`I am counting on you. Defeat zombies (${kills}/3)`];
const REPORT = ["It is quiet tonight. But something bigger leads them."];
const READY = ["The beast is in the field behind me. Bring your friends!"];
const FIGHT = ["There it is! Get it!"];
const THANKS = ["You saved my field! Take this."];
const FRIEND = ["The wheat grows well, thanks to you."];
const DEFEATED = "The Beast is defeated!";

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only features

  const join = async (name: string): Promise<BehaviorBot> => {
    const bot = await t.connect(name);
    await t.console(`gamemode creative ${name}`);
    return bot;
  };
  /** The farmer says exactly these lines after `act`. Resolves with the mark from before it. */
  const hear = async (
    bot: BehaviorBot,
    lines: readonly string[],
    act: () => Promise<unknown>,
  ): Promise<number> => {
    const from = bot.mark();
    await act();
    const wanted = lines.map((line) => `Farmer: ${line}`).join(" | ");
    await t.waitUntil(
      `${bot.username} hears "${wanted}"`,
      () =>
        bot.messages
          .slice(from)
          .filter((m) => m.startsWith("Farmer: "))
          .join(" | "),
      (said) => said === wanted,
    );
    return from;
  };
  /** Right-click the farmer. */
  const talk = (bot: BehaviorBot, lines: readonly string[]): Promise<number> =>
    hear(bot, lines, async () => {
      await t.console(`tp ${bot.username} -700.5 -60 697.5 0 0`);
      await bot.activateEntityByName("mannequin");
    });

  const kill = async (by: BehaviorBot): Promise<void> => {
    await t.console(
      `execute at ${by.username} run summon zombie ~2 ~ ~ {NoAI:1b,Tags:["farmprey"],DeathLootTable:"minecraft:empty"}`,
    );
    await t.waitForEntity("@e[tag=farmprey]");
    await t.console(
      `damage @e[tag=farmprey,limit=1] 1000 minecraft:player_attack by ${by.username}`,
    );
    await t.waitForNoEntity("@e[tag=farmprey]");
  };
  const hitBeast = async (by: BehaviorBot, amount: number): Promise<void> => {
    await t.console(
      `damage @e[type=ravager,limit=1] ${amount} minecraft:player_attack by ${by.username}`,
    );
    await t.sleep(700); // too soon after a hit, the next one would not count in full
  };
  /** The server finds this many of an item on the player. */
  const holds = async (bot: BehaviorBot, item: string, count: number): Promise<void> => {
    const check =
      count === 0
        ? `unless items entity ${bot.username} container.* ${item}`
        : `if items entity ${bot.username} container.* ${item}[count=${count}]`;
    // With the number: a late answer must not pass for that of the next check.
    const found = `found ${count} ${item}`;
    const from = bot.mark();
    await t.waitUntil(`${bot.username} holds ${count} ${item}`, async () => {
      await t.console(`execute ${check} run tellraw ${bot.username} "${found}"`);
      return bot.messages.slice(from).includes(found);
    });
  };

  let ann = await join("FarmAnn");
  const ben = await join("FarmBen");
  /** Ann has the farmer call the beast, and both go to fight it. */
  const callBeast = async (): Promise<void> => {
    const from = await talk(ann, READY);
    await hear(ann, FIGHT, () => ann.clickChat(from, "[Call it]"));
    await t.console("tp FarmAnn -700.5 -60 712.5 0 0");
    await t.console("tp FarmBen -692.5 -60 712.5 0 0"); // not where he would pick up what she drops
    await t.waitForEntity("@e[type=ravager]");
  };
  try {
    // Every suite starts on peaceful, where a zombie is gone at once.
    await t.console("difficulty easy");

    // -- Only Ann takes the quest, and only her kills count. --
    await ben.clickChat(await talk(ben, HELLO), "[Not now]");
    let from = await talk(ann, HELLO);
    await hear(ann, WAITING(0), () => ann.clickChat(from, "[I will help]"));
    await ann.waitNew(from, "Quest: Defeat zombies (0/3)");
    await kill(ben);
    await kill(ann);
    await talk(ann, WAITING(1));
    await talk(ben, HELLO);

    // -- She leaves, comes back, and goes on where she was. --
    ann.disconnect();
    ann = await join("FarmAnn");
    await talk(ann, WAITING(1));
    await kill(ann);
    from = ann.mark();
    await kill(ann);
    await ann.waitNew(from, "Quest: Tell the farmer");

    // -- The beast, and a reload in the middle of the fight. --
    from = await talk(ann, REPORT);
    await hear(ann, READY, () => ann.clickChat(from, "[Go on]"));
    await ann.waitNew(from, "Quest: Defeat the beast");
    await callBeast();
    await talk(ann, FIGHT);
    await talk(ben, HELLO);
    await t.console("tp FarmAnn -700.5 -60 712.5 0 0");
    from = ann.mark();
    await hitBeast(ann, 200);
    await ann.waitNew(from, "The Beast is angry!");
    await t.console("skript-ts reload");
    await t.waitForNoEntity("@e[type=ravager]");

    // -- Ann calls it again, but leaves. Ben wins alone: her quest waits. --
    await callBeast();
    await hitBeast(ann, 100);
    ann.disconnect();
    from = ben.mark();
    await hitBeast(ben, 1000);
    await ben.waitNew(from, DEFEATED);
    await holds(ben, "gold_ingot", 5);
    ann = await join("FarmAnn");

    // -- Together: gold for both, and the quest goes on for Ann. Her hands
    // are full, so hers falls at her feet, and his does not change. --
    await callBeast();
    await holds(ann, "gold_ingot", 0);
    await t.console("give FarmAnn dirt 2304");
    from = ann.mark();
    await hitBeast(ann, 100);
    // On a newer server, somebody in creative mode picks up what there is no
    // room for, and it is gone.
    await t.console("gamemode survival FarmAnn");
    await hitBeast(ben, 1000);
    await ann.waitNew(from, DEFEATED);
    await ann.waitNew(from, "Quest: Go back to the farmer");
    await holds(ben, "gold_ingot", 10);
    await holds(ann, "gold_ingot", 0);
    const dropped =
      '@e[type=item,x=-700.5,y=-60,z=712.5,distance=..4,limit=1,nbt={Item:{id:"minecraft:gold_ingot",count:5}}]';
    await t.waitForEntity(dropped);
    await t.console("clear FarmAnn dirt");
    await t.console(`tp ${dropped} FarmAnn`); // it may lie just out of reach
    await holds(ann, "gold_ingot", 5);
    await t.console("gamemode creative FarmAnn");

    // -- The reward waits for room, and comes once. --
    await t.console("give FarmAnn dirt 2304");
    from = await talk(ann, THANKS);
    await ann.clickChat(from, "[Thank you]");
    await ann.waitNew(from, "Quest: Make room for the reward first.");
    await ann.expectNone(from, `Farmer: ${FRIEND[0]}`);
    await t.console("clear FarmAnn dirt");
    from = await talk(ann, THANKS);
    await hear(ann, FRIEND, () => ann.clickChat(from, "[Thank you]"));
    await ann.waitNew(from, "Quest: Finished!");
    await ann.clickChat(from, "[Thank you]");
    await talk(ann, FRIEND);
    await holds(ann, "emerald", 10);

    // -- Nothing of this was Ben's quest. --
    await talk(ben, HELLO);
    await ben.expectNone(0, /^Quest: /);
  } finally {
    await t.console("kill @e[type=ravager]");
    await t.console("kill @e[tag=farmprey]");
    await t.console("clear FarmAnn");
    await t.console("clear FarmBen");
    await t.console("kill @e[type=item]");
    ann.disconnect();
    ben.disconnect();
  }
});
