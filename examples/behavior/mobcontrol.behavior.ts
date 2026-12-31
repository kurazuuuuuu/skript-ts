import { type BehaviorBot, defineBehavior } from "../../src/behavior.js";

/**
 * Steering mobs (examples/mobcontrol.ts), with the same expectations in
 * both modes, in a small pen. The guard has its own AI and may stroll
 * between the steps, so nothing here depends on its exact place.
 */

/** Run a command and return the first message after it that matches. */
async function ask(bot: BehaviorBot, command: string, answer: RegExp): Promise<string> {
  const mark = bot.messages.length;
  bot.chat(command);
  return next(bot, mark, answer);
}

/** The first message from number `mark` on that matches. */
async function next(bot: BehaviorBot, mark: number, answer: RegExp): Promise<string> {
  const deadline = Date.now() + 25_000;
  for (;;) {
    const fresh = bot.messages.slice(mark);
    const hit = fresh.find((m) => answer.test(m));
    if (hit !== undefined) return hit;
    if (Date.now() >= deadline) {
      throw new Error(`no answer like ${answer}; got: ${fresh.join(" | ")}`);
    }
    await new Promise((r) => setTimeout(r, 25));
  }
}

async function until(what: string, done: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 30_000;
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

/** Whether `/execute if ...` passes. */
async function test(bot: BehaviorBot, condition: string): Promise<boolean> {
  return /passed/i.test(await ask(bot, `/execute if ${condition}`, /^Test (passed|failed)/i));
}

const there = (bot: BehaviorBot, tag: string): Promise<boolean> =>
  test(bot, `entity @e[tag=${tag}]`);

/** The numbers of one value of an entity. */
async function data(bot: BehaviorBot, who: string, key: string): Promise<number[]> {
  const answer = await ask(bot, `/data get entity ${who} ${key}`, /has the following entity data/);
  return (answer.split("entity data:")[1]!.match(/-?\d+(\.\d+)?(E-?\d+)?/g) ?? []).map(Number);
}

/** How far a mob looks up (below 0) or down. */
const pitch = async (bot: BehaviorBot, tag: string): Promise<number> =>
  (await data(bot, `@e[tag=${tag},limit=1]`, "Rotation"))[1]!;

const cowHealth = async (bot: BehaviorBot): Promise<number[]> =>
  data(bot, "@e[tag=mc-cow,limit=1]", "Health");

export default defineBehavior(async (t) => {
  const bot = await t.connect("MobBot");
  const clear = async (): Promise<void> => {
    await t.console("kill @e[type=!player,x=900,y=-60,z=904,distance=..40]");
  };
  /** The guard at its post and two fresh cows beside it. */
  const spawn = async (): Promise<void> => {
    await clear();
    await until("the last ones are gone", async () => !(await there(bot, "mc-guard")));
    await ask(bot, "/mcspawn", /^mcspawn: done$/);
  };
  /** The guard walks from its post to the gate. */
  const walks = async (what: string): Promise<void> => {
    await t.console("tp @e[tag=mc-guard] 900.5 -60 900.5");
    await ask(bot, "/mcgo", /^mcgo: done$/);
    if (!(await test(bot, "entity @e[tag=mc-guard,x=900.5,y=-60,z=908.5,distance=..4]"))) {
      throw new Error(`${what}: the guard did not walk to the gate`);
    }
  };
  try {
    await t.console("op MobBot");
    await t.console("gamemode creative MobBot");
    // An earlier suite may leave the world on peaceful, where the husk is gone at once.
    await t.console("difficulty easy");
    await t.console("execute in minecraft:overworld run tp MobBot 896.5 -60 910.5 0 0");
    await until("the bot is there", async () => bot.blockNameAt(896, -61, 910) !== null);
    // A closed pen, so that the guard cannot stroll away.
    await t.console("fill 894 -61 897 906 -56 912 barrier hollow");
    await t.console("fill 894 -61 897 906 -61 912 stone");
    await t.console("tp MobBot 896.5 -60 910.5 0 0");
    await spawn();

    // -- Distances. --
    const mark = bot.messages.length;
    await ask(bot, "/mcdistance", /^mcdistance: \d/);
    expect(
      "distances",
      bot.messages.slice(mark).filter((m) => m.startsWith("mcdistance")),
      ["mcdistance: near", "mcdistance: none to nothing", "mcdistance: 3 8 7 4"],
    );

    // -- One look: still up after four seconds, over after seven. --
    let from = bot.messages.length;
    bot.chat("/mclook");
    await next(bot, from, /^mclook: 80 ticks$/);
    const up = await pitch(bot, "mc-guard");
    if (up > -20) throw new Error(`after 80 ticks the guard looks at ${up}, not up`);
    expect("a cow without AI", await pitch(bot, "mc-cow"), 0);
    await next(bot, from, /^mclook: 140 ticks$/);
    const down = await pitch(bot, "mc-guard");
    if (down < -15) throw new Error(`after 140 ticks the guard still looks up: ${down}`);

    // -- A look follows an entity that moves. --
    from = bot.messages.length;
    bot.chat("/mcwatch");
    await t.console("tp @e[tag=mc-cow] 903.5 -50 900.5");
    await until("the guard looks up to the cow", async () => (await pitch(bot, "mc-guard")) < -20);
    await t.console("tp @e[tag=mc-cow] 903.5 -60 900.5");
    await until("the guard looks down again", async () => (await pitch(bot, "mc-guard")) > -15);
    await next(bot, from, /^mcwatch: done$/);

    // -- A player turns at once. --
    await t.console("tp MobBot 896.5 -60 900.5 0 0");
    await ask(bot, "/mcturn", /^mcturn: done$/);
    const [yaw] = await data(bot, "MobBot", "Rotation");
    expect("the player looks east", Math.round((yaw! + 360) % 360), 270);
    await t.console("tp MobBot 896.5 -60 910.5 0 0");

    // -- Nothing there: nothing happens, and no target is left over. --
    // The player looks at the cow: for a player, Skript's own syntax would
    // delete what they look at.
    await t.console("tp MobBot 903.5 -60 903.5 180 20");
    await until("the player faces the cow", async () => {
      const [facing] = await data(bot, "MobBot", "Rotation");
      return Math.round(Math.abs(facing!)) === 180;
    });
    await ask(bot, "/mcnobody", /^mcnobody: done$/);
    expect("the cow is still there", await there(bot, "mc-cow"), true);
    await t.console("tp MobBot 896.5 -60 910.5 0 0");
    await walks("without a target from a variable");
    expect("the cow was left alone", await cowHealth(bot), [10]);
    await ask(bot, "/mcpeace", /^mcpeace: done$/);
    await walks("with no target");
    expect("the cow is still well", await cowHealth(bot), [10]);

    // -- The last target counts. --
    await ask(bot, "/mcattack", /^mcattack: done$/);
    await until("the other cow is dead", async () => !(await there(bot, "mc-other")));
    expect("only the other cow was hurt", await cowHealth(bot), [10]);

    // -- The time without damage. --
    await t.console("kill @e[tag=mc-guard]");
    expect("hits", await ask(bot, "/mchits", /^mchits: /), "mchits: 4.5 4 3.5 3.5 3");

    // -- A killed cow: the guard looks where it was last. --
    await spawn();
    await t.console("tp @e[tag=mc-cow] 903.5 -50 900.5");
    await until("the cow is up", () =>
      test(bot, "entity @e[tag=mc-cow,x=903.5,y=-50,z=900.5,distance=..1]"),
    );
    await t.console("kill @e[tag=mc-cow]");
    await until("the cow is gone", async () => !(await there(bot, "mc-cow")));
    bot.chat("/mcwatch");
    await until("the guard looks up", async () => (await pitch(bot, "mc-guard")) < -20);

    // -- An entity whose chunk is unloaded. --
    await t.console("forceload add 1300 900");
    await until("the far chunk is there", () => test(bot, "loaded 1300 -60 900"));
    await ask(bot, "/mcfar", /^mcfar: done$/);
    await until("the far cow is there", () => there(bot, "mc-far"));
    await t.console("forceload remove 1300 900");
    await until("the far cow is unloaded", async () => !(await there(bot, "mc-far")));
    await ask(bot, "/mcunloaded", /^mcunloaded: 400$/);
    await walks("after the far cow");
  } finally {
    await clear();
    await t.console("forceload add 1300 900");
    await t.sleep(1000);
    await t.console("kill @e[tag=mc-far]");
    await t.console("forceload remove 1300 900");
    await t.console("fill 894 -61 897 906 -56 912 air");
    await t.console("fill 894 -61 897 906 -61 912 grass_block");
    await t.console("difficulty peaceful"); // as the suites that follow expect it
    await t.console("deop MobBot");
    bot.disconnect();
  }
});
