import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defineBehavior, type BehaviorBot } from "../../src/behavior.js";

// joinquit.ts: the join and quit lines as another player receives them,
// and what the server log says.
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine only
  const watcher = await t.connect("WatchBot");
  const bots: BehaviorBot[] = [];
  const suffix = String(Date.now() % 100_000);
  const enter = async (name: string): Promise<BehaviorBot> => {
    const bot = await t.connect(name);
    bots.push(bot);
    return bot;
  };
  /** A bot joins and leaves; returns the lines about it that the watcher got. */
  const visit = async (name: string, joined: RegExp, left: RegExp): Promise<void> => {
    const from = watcher.mark();
    const bot = await enter(name);
    await watcher.waitNew(from, joined);
    bot.disconnect();
    await watcher.waitNew(from, left);
  };
  try {
    // Nothing set: the server's own lines.
    await visit("JqPlain", /^JqPlain joined the game/, /^JqPlain left the game/);

    // Replaced, formatted like any sent text.
    let from = watcher.mark();
    await visit("JqFancy", /^\+ JqFancy$/, /^- JqFancy$/);
    await watcher.expectNone(from, /JqFancy (joined|left) the game/);
    const plus = await watcher.waitNew(from, /^\+ JqFancy$/);
    const formatted = watcher.formattedMessage(watcher.messages.indexOf(plus.msg));
    if (!/#ff8800[^}]*bold\}\+/i.test(formatted)) {
      throw new Error(`join line is not formatted: ${formatted}`);
    }

    // null: no line at all.
    from = watcher.mark();
    const quiet = await enter("JqQuiet");
    await quiet.sync();
    quiet.disconnect();
    await t.passTicks(20);
    await watcher.expectNone(from, /JqQuiet (joined|left) the game/);

    // An empty text: Paper sends no line either.
    from = watcher.mark();
    const empty = await enter("JqEmpty");
    await empty.sync();
    await watcher.expectNone(from, /^$|JqEmpty joined the game/);
    empty.disconnect();

    // A text with no value changes nothing.
    await visit("JqKeep", /^JqKeep joined the game/, /^JqKeep left the game/);

    // After a wait the line is out already.
    from = watcher.mark();
    const late = await enter("JqLate");
    await late.waitForMessage("joinquit: late done");
    await watcher.waitNew(from, /^JqLate joined the game/);
    await watcher.expectNone(from, /too late/);
    late.disconnect();
    await watcher.waitNew(from, /^JqLate left the game/);

    // Outside the events: nothing, and the statements after it run.
    from = watcher.mark();
    await watcher.run("/jqcmd", "joinquit: cmd done");
    await watcher.expectNone(from, /from a command/);

    // A first join runs both events: the later handler wins.
    const both = `JqBoth${suffix}`;
    await visit(both, new RegExp(`^welcome ${both}$`), new RegExp(`^${both} left the game`));
    await t.passTicks(5);
    await visit(both, new RegExp(`^again ${both}$`), new RegExp(`^${both} left the game`));

    // A kick runs onQuit too, and its line is the one set there.
    from = watcher.mark();
    await enter("JqFancyK");
    await watcher.waitNew(from, /^\+ JqFancyK$/);
    await t.console("minecraft:kick JqFancyK");
    await watcher.waitNew(from, /^- JqFancyK$/);

    // The log shows the replaced lines, and no line for null.
    await t.passTicks(20);
    const log = readFileSync(join(t.serverDir, "logs", "latest.log"), "utf8");
    for (const line of log.split("\n").filter((l) => /Jq(Fancy|Quiet)/.test(l))) console.log(line);
    for (const expected of [/\+ JqFancy\b/, /- JqFancy\b/, /- JqFancyK\b/]) {
      if (!expected.test(log)) throw new Error(`not in the server log: ${expected}`);
    }
    if (/Jq(Fancy|Quiet)K? (joined|left) the game/.test(log)) {
      throw new Error("the server log still has a default line");
    }
  } finally {
    for (const bot of bots) bot.disconnect();
    watcher.disconnect();
  }
});
