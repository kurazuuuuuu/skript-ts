import { defineBehavior } from "../../src/behavior.js";

// quest.ts: a quest from start to reward, and what must not happen on
// the way: steps taken twice, early or late, a reload in the middle, a
// stage name of an earlier version, an inventory without room for all of it.
//
// Everything the quest says is awaited from the step that causes it.
// That a step does nothing is checked with /quest status after it: the
// server answers in order, so whatever the step said would come before
// the answer.
const TITLE = "次の目標: ";
const HUNT = "ゾンビを倒す";
const REPORT = "鍛冶屋に報告する";
const PAID = "試練を終えた!";
const FULL = "持ち物に空きが無い";

export default defineBehavior(async (t) => {
  const bot = await t.connect("QuestBot");
  try {
    /** Wait for a message that arrives after the mark. */
    const waitNew = async (mark: number, wanted: string | RegExp): Promise<string> => {
      const deadline = Date.now() + 15_000;
      for (;;) {
        const fresh = bot.messages.slice(mark);
        const hit = fresh.find((m) => (typeof wanted === "string" ? m === wanted : wanted.test(m)));
        if (hit !== undefined) return hit;
        if (Date.now() >= deadline) {
          throw new Error(
            `timed out waiting for ${String(wanted)}; since then: ${fresh.join(" | ") || "(none)"}`,
          );
        }
        await t.sleep(50);
      }
    };
    /** What the quest says from a step up to the answer of /quest status, which ends with the goal. */
    const said = async (step: () => Promise<void> | void): Promise<string[]> => {
      const mark = bot.messages.length;
      await step();
      const asked = bot.messages.length;
      bot.chat("/quest status");
      await waitNew(asked, /^試練の目標: /);
      return bot.messages
        .slice(mark)
        .filter((m) => m.startsWith("試練") || m.startsWith(TITLE) || m === FULL);
    };
    const expect = async (
      what: string,
      step: () => Promise<void> | void,
      lines: readonly string[],
    ): Promise<void> => {
      const actual = await said(step);
      if (actual.join("\n") !== lines.join("\n")) {
        throw new Error(`${what}: expected ${lines.join(" | ")}, got ${actual.join(" | ")}`);
      }
    };
    const quest = (action: string) => (): void => bot.chat(`/quest ${action}`);
    const hunting = (kills: number): string[] => [
      "試練: 狩りの途中",
      `試練の目標: ${HUNT} (${kills}/3)`,
    ];
    const reporting = ["試練: 狩りを終えた", `試練の目標: ${REPORT}`];
    const finished = ["試練: 終えた", "試練の目標: <none>"];

    let checks = 0;
    /** Ask the server until the condition of an `execute` holds; `what` describes it. */
    const until = async (condition: string, what: string): Promise<void> => {
      const mark = bot.messages.length;
      const deadline = Date.now() + 15_000;
      // With a number: a late answer must not pass for that of the next check.
      const answer = `${what} (${++checks})`;
      while (!bot.messages.slice(mark).includes(answer)) {
        if (Date.now() >= deadline) throw new Error(`timed out waiting until ${what}`);
        await t.console(`execute ${condition} run tellraw QuestBot "${answer}"`);
        await t.sleep(100);
      }
    };

    /** Kill a zombie next to the bot in one blow, dealt by the given entity. */
    const kill = (by: string) => async (): Promise<void> => {
      await t.console(
        'execute at QuestBot run summon minecraft:zombie ~2 ~ ~ {NoAI:1b,Tags:["questprey"],DeathLootTable:"minecraft:empty"}',
      );
      await t.console(
        `damage @e[tag=questprey,limit=1] 1000 minecraft:mob_attack${by === "" ? "" : ` by ${by}`}`,
      );
      // Most of these kills must change nothing, which a blow that missed would not show.
      await until("unless entity @e[tag=questprey]", "the zombie is dead");
    };
    const byBot = kill("QuestBot");
    /** Wait until the bot holds exactly this many of each. */
    const expectItems = async (diamonds: number, gold: number): Promise<void> => {
      const held = (item: string, count: number): string =>
        count === 0
          ? `unless items entity QuestBot container.* minecraft:${item}`
          : `if items entity QuestBot container.* minecraft:${item}[count=${count}]`;
      await until(
        `${held("diamond", diamonds)} ${held("gold_ingot", gold)}`,
        `the bot holds ${diamonds} diamonds and ${gold} gold ingots`,
      );
    };

    await t.console("op QuestBot"); // for the reload; the server also lets operators type faster
    // Every suite starts on peaceful, where a zombie is gone at once.
    await t.console("difficulty easy");
    await t.console("tp QuestBot 900 -60 900");
    // A zombie summoned before its chunk is loaded is there, but no selector
    // finds it yet: the blow would hit nothing.
    await until("at QuestBot if loaded ~2 ~ ~ if loaded ~-2 ~ ~", "the ground is loaded");

    // --- not started ---
    const untouched = ["試練: まだ受けていない", "試練の目標: <none>"];
    await expect("before the start", () => {}, untouched);
    await expect("a kill before the start", byBot, untouched);
    await expect("reporting before the start", quest("report"), untouched);

    // --- the first stage ---
    await expect("accepting", quest("accept"), [`${TITLE}${HUNT} (0/3)`, ...hunting(0)]);
    await expect("reporting too early", quest("report"), hunting(0));
    await expect("the first kill", byBot, hunting(1));
    await expect("accepting again", quest("accept"), hunting(1));
    await expect("a kill by nobody", kill(""), hunting(1));
    await t.console(
      'execute at QuestBot run summon minecraft:zombie ~-2 ~ ~ {NoAI:1b,Invulnerable:1b,Tags:["questrival"]}',
    );
    await expect("a kill by a zombie", kill("@e[tag=questrival,limit=1]"), hunting(1));

    // --- a reload keeps the progress ---
    const beforeReload = bot.messages.length;
    bot.chat(t.mode === "engine" ? "/skript-ts reload" : "/skript reload quest");
    await waitNew(beforeReload, /reloaded/i);
    await expect("after a reload", () => {}, hunting(1));

    await expect("the second kill", byBot, hunting(2));
    await expect("the third kill", byBot, [`${TITLE}${REPORT}`, ...reporting]);
    await expect("a kill too many", byBot, reporting);

    // --- no room for the reward: nothing is lost, nothing is finished ---
    await t.console("clear QuestBot");
    await t.console("give QuestBot minecraft:dirt 2304"); // all 36 slots
    await expect("reporting without room", quest("report"), [FULL, ...reporting]);
    await expectItems(0, 0);

    // --- the reward, once ---
    await t.console("clear QuestBot");
    await expect("reporting", quest("report"), [PAID, ...finished]);
    await expectItems(3, 5);
    await expect("reporting again", quest("report"), finished);
    await expect("accepting a finished quest", quest("accept"), finished);
    await expect("a kill after the end", byBot, finished);
    await expectItems(3, 5);

    // --- a stage saved under its old name ---
    await expect("the old stage name", quest("old"), hunting(2));
    // The status above has already written the new name, so set the old one
    // again. The kill comes from the console, which does not wait for what
    // the bot sends: let the bot say when its command has run.
    const beforeOld = bot.messages.length;
    quest("old")();
    bot.chat('/tellraw QuestBot "the old name is set"');
    await waitNew(beforeOld, "the old name is set");
    await expect("a kill with the old name", byBot, [`${TITLE}${REPORT}`, ...reporting]);

    // --- room for one of the two items: the other one is dropped ---
    await t.console("clear QuestBot");
    await t.console("give QuestBot minecraft:dirt 2304");
    await t.console("clear QuestBot minecraft:dirt 64"); // one free slot
    await expect("reporting with one free slot", quest("report"), [PAID, ...finished]);
    await expectItems(3, 0);
    // The gold lies near the bot, perhaps out of reach: bring it over.
    await t.console("clear QuestBot minecraft:dirt");
    await t.console(
      'tp @e[type=minecraft:item,limit=1,nbt={Item:{id:"minecraft:gold_ingot"}}] QuestBot',
    );
    await expectItems(3, 5);

    await expect("a reset", quest("reset"), untouched);

    // --- a big reward: what does not fit is dropped in stacks, and an
    // item without a value does not keep the quest from ending ---
    await t.console("clear QuestBot");
    await t.console("give QuestBot minecraft:dirt 2048"); // four free slots: enough for the gold alone
    await t.console("gamemode spectator QuestBot"); // so that it picks nothing up
    const mark = bot.messages.length;
    bot.chat("/quest hoard");
    await waitNew(mark, "蓄えをもらった!");
    await t.console(
      `execute as @e[type=minecraft:item,nbt={Item:{id:"minecraft:gold_ingot"}}] run tellraw QuestBot ["gold ",{"nbt":"Item.count","entity":"@s"}]`,
    );
    await t.console('tellraw QuestBot "that was the gold"');
    await waitNew(mark, "that was the gold");
    const stacks = bot.messages.slice(mark).filter((m) => m.startsWith("gold "));
    if (stacks.sort().join() !== "gold 64,gold 64,gold 64,gold 8") {
      throw new Error(`200 gold ingots must lie there in stacks, got ${stacks.join() || "none"}`);
    }
  } finally {
    await t.console("gamemode survival QuestBot");
    await t.console('kill @e[type=minecraft:item,nbt={Item:{id:"minecraft:gold_ingot"}}]');
    await t.console("kill @e[tag=questprey]");
    await t.console("kill @e[tag=questrival]");
    bot.disconnect();
  }
});
