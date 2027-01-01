import { defineBehavior } from "../../src/behavior.js";

// bossrules.ts: the rules of bosses that a whole fight (boss.behavior.ts)
// does not show. The script counts the ticks, so a slow server changes nothing.

function expect(what: string, got: unknown, want: unknown): void {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  }
}

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only feature
  const bot = await t.connect("RuleBot");
  const guest = await t.connect("RuleGuest");
  const dummy = "@e[tag=bossrules]";
  const since = (from: number, text: RegExp): string[] =>
    bot.messages.slice(from).filter((m) => text.test(m));
  /** The first message from number `from` on that matches. */
  const next = async (from: number, text: RegExp): Promise<string> => {
    const deadline = Date.now() + 20_000;
    for (;;) {
      const [hit] = since(from, text);
      if (hit !== undefined) return hit;
      if (Date.now() >= deadline) {
        throw new Error(`no message like ${text}; got: ${bot.messages.slice(from).join(" | ")}`);
      }
      await t.sleep(25);
    }
  };
  /** Run /bossrules and compare the health it answers with; resolves with where its messages begin. */
  const run = async (action: string, health: number): Promise<number> => {
    const from = bot.messages.length;
    bot.chat(`/bossrules ${action}`);
    const answer = await next(from, new RegExp(`^bossrules: ${action}, `));
    expect(`/bossrules ${action}`, answer, `bossrules: ${action}, health ${health}`);
    return from;
  };
  const kill = async (): Promise<void> => {
    await t.console(`kill ${dummy}`);
    await run("state", 0);
  };
  try {
    for (const name of ["RuleBot", "RuleGuest"]) await t.console(`gamemode creative ${name}`);
    await t.console("op RuleBot");
    await t.console("tp RuleBot 5320.5 -60 5214.5");
    while (bot.blockNameAt(5320, -61, 5208) === null) await t.sleep(50);

    // -- The first skill of a phase comes everyTicks after it began, whatever began it. --
    for (const [what, command] of [
      ["the health", "half"],
      ["a command", "second"],
      ["a skill of the phase before", null],
    ] as const) {
      const from = await run("start", 1);
      if (command !== null) bot.chat(`/bossrules ${command}`);
      const first = await next(from, /^bossrules: strike after /);
      expect(`the phase begun by ${what}`, first, "bossrules: strike after 20");
      await kill();
    }

    // -- A hit cancelled after the boss has seen it does not stand in the way of the next ones. --
    const from = await run("start", 1);
    await run("shield", 0.9);

    // -- minShare 0: whoever did damage, and nobody else. --
    await kill();
    expect("the reward", since(from, / took /), ["bossrules: RuleBot took 0.1"]);
  } finally {
    await t.console(`kill ${dummy}`);
    for (const name of ["RuleBot", "RuleGuest"]) await t.console(`clear ${name}`);
    await t.console("deop RuleBot");
    guest.disconnect();
    bot.disconnect();
  }
});
