import { type BehaviorBot, type BossBarPacket, defineBehavior } from "../../src/behavior.js";

// boss.ts: a fight from start to reward, and every way it can end
// without one. The hits are /damage commands of a fixed amount, and the
// health and the phase are read off the boss bar's packets.
const NAME = "Stone Golem";
const WAKES = "The Stone Golem wakes up.";
const FURIOUS = "The golem is furious!";
const HUNTS = "The golem is coming for you!";
const SHAKES = "The ground shakes!";
const FALLEN = "The Stone Golem has fallen! Your share: ";
/** The actions of a boss bar packet. */
const [ADD, REMOVE, STYLE] = [0, 1, 4];
const [RED, PURPLE] = [2, 5];

async function until(what: string, done: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 40_000;
  while (!(await done())) {
    if (Date.now() >= deadline) throw new Error(`timed out waiting until ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

function expect(what: string, got: unknown, want: unknown): void {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  }
}

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only feature
  const bot = await t.connect("BossBot");
  const guest = await t.connect("BossGuest");
  /** Where the messages and the packets of the current step begin. */
  const from = { said: 0, guestSaid: 0, bars: 0 };
  const mark = (): void => {
    from.said = bot.messages.length;
    from.guestSaid = guest.messages.length;
    from.bars = bot.bossBarPackets().length;
  };
  const heard = (text: string): Promise<void> =>
    until(`"${text}" is said`, () => bot.messages.slice(from.said).includes(text));
  const shares = (who: BehaviorBot, since: number): string[] =>
    who.messages.slice(since).filter((m) => m.startsWith(FALLEN));
  const bar = (action: number): Promise<BossBarPacket> =>
    bot.waitForBossBarAction(action, 40_000, from.bars);
  const barShows = (health: number): Promise<void> =>
    until(`the bar shows ${health}`, () => {
      const packets = bot.bossBarPackets().slice(from.bars);
      const last = packets.filter((p) => p.health !== undefined).at(-1);
      return Math.abs((last?.health ?? -1) - health) < 0.0001;
    });
  /** Run /boss and return its answer. */
  const boss = async (action: string): Promise<string> => {
    const since = bot.messages.length;
    bot.chat(`/boss ${action}`);
    let answer: string | undefined;
    await until(`/boss ${action} answers`, () => {
      answer = bot.messages.slice(since).find((m) => m.startsWith(`boss: ${action}, `));
      return answer !== undefined;
    });
    return (answer as string).slice(`boss: ${action}, `.length);
  };
  const damage = (amount: number, by?: string): Promise<void> =>
    t.console(
      `damage @e[tag=boss-golem,limit=1] ${amount} ` +
        (by === undefined ? "minecraft:lava" : `minecraft:player_attack by ${by}`),
    );
  const start = async (): Promise<BossBarPacket> => {
    mark();
    expect("/boss start", await boss("start"), "health 1");
    return bar(ADD);
  };
  const enter = async (): Promise<void> => {
    await t.console("tp BossBot 5208.5 -60 5214.5");
    await t.console("tp BossGuest 5210.5 -60 5214.5");
    await until("the arena is there", () => bot.blockNameAt(5208, -61, 5208) !== null);
  };
  try {
    for (const name of ["BossBot", "BossGuest"]) {
      await t.console(`op ${name}`);
      await t.console(`gamemode creative ${name}`);
    }
    await enter();
    expect("before the fight", await boss("state"), "no fight");

    // -- The fight begins. --
    const shown = await start();
    expect("the bar", [shown.title, shown.health, shown.color], [NAME, 1, RED]);
    expect("woke up once", bot.messages.slice(from.said).filter((m) => m === WAKES).length, 1);
    mark();
    expect("a second start", await boss("start"), "health 1");
    expect("does nothing", bot.bossBarPackets().length, from.bars);

    // -- 5000 health: hits are scaled down, and hits too soon after another do not add up. --
    await boss("flurry");
    await barShows(0.86);
    await t.sleep(700); // longer than the pause after a hit
    await damage(100, "BossGuest");
    await barShows(0.84);

    // -- A skill on demand. --
    await boss("slam");
    await heard(SHAKES);

    // -- The second phase, with its own skill and color. --
    mark();
    await damage(1700, "BossBot");
    await heard(FURIOUS);
    await barShows(0.5);
    expect("the color", (await bar(STYLE)).color, PURPLE);
    await heard(HUNTS);

    // -- It stays in its arena. --
    await t.console("tp @e[tag=boss-golem] 5208.5 -60 5232.5");
    await until("the golem is back", async () => {
      const since = bot.messages.length;
      bot.chat("/execute if entity @e[tag=boss-golem,x=5208.5,y=-60,z=5208.5,distance=..16]");
      await until("the test answers", () =>
        bot.messages.slice(since).some((m) => m.startsWith("Test ")),
      );
      return bot.messages.slice(since).some((m) => m.startsWith("Test passed"));
    });

    // -- The reward: more damage than there is health counts as the rest. --
    mark();
    await damage(100_000, "BossBot");
    await bar(REMOVE);
    await until("both are paid", () => shares(guest, from.guestSaid).length > 0);
    expect("the share", shares(bot, from.said), [`${FALLEN}0.98`]);
    expect("the guest's share", shares(guest, from.guestSaid), [`${FALLEN}0.02`]);
    await bot.expectInventoryItem("gold_ingot");
    expect("after the fight", await boss("state"), "no fight");

    // -- Under 2% there is no reward, and the last fight does not count. --
    await start();
    await damage(99, "BossGuest");
    await barShows(0.9802);
    await t.sleep(700);
    expect("on to the second phase", await boss("rage"), "health 0.98");
    await heard(FURIOUS);
    await damage(100_000, "BossBot");
    await bar(REMOVE);
    await until("the bot is paid", () => shares(bot, from.said).length > 0);
    expect("the share", shares(bot, from.said), [`${FALLEN}0.98`]);
    await boss("state");
    expect("the guest's share", shares(guest, from.guestSaid), []);

    // -- What is nobody's damage pays nobody. --
    await start();
    await damage(4900);
    await barShows(0.02);
    await t.sleep(700);
    await damage(100_000);
    await bar(REMOVE);
    await boss("state");
    expect("no share", shares(bot, from.said), []);

    // -- Every other end: called off, reloaded, chunk unloaded. --
    await start();
    expect("/boss stop", await boss("stop"), "no fight");
    await bar(REMOVE);

    await start();
    await damage(1000, "BossBot");
    await barShows(0.8);
    await t.console("skript-ts reload");
    await bar(REMOVE);
    expect("after the reload", await boss("state"), "no fight");

    await start();
    await t.console("tp BossGuest 5400.5 -60 5400.5");
    await t.console("tp BossBot 5400.5 -60 5400.5");
    await bar(REMOVE);
    await until("the chunk is unloaded", async () => (await boss("state")) === "no fight");
    await enter();
    expect("back in the arena", await boss("state"), "no fight");
    expect("nobody won", shares(bot, from.said), []);
  } finally {
    await t.console("kill @e[tag=boss-golem]");
    await t.console("kill @e[type=item,x=5208,y=-60,z=5208,distance=..40]");
    for (const name of ["BossBot", "BossGuest"]) {
      await t.console(`clear ${name}`);
      await t.console(`deop ${name}`);
    }
    guest.disconnect();
    bot.disconnect();
  }
});
