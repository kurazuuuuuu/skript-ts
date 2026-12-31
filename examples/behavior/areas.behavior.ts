import { defineBehavior, type BehaviorBot } from "../../src/behavior.js";

// areas.ts (ext-events U3): area enter/leave and isInArea,
// ENGINE-ONLY - under Skript mode the script is not deployed at
// all, so the test only exercises the feature when t.mode is
// "engine".
//
// The sample defines "extzone" over x/z 400..404, y -60..-58. The
// bot gets in and out of it on foot, by teleports, by leaving and
// joining the server, and by respawning; a second bot listens, and
// every transition has to be heard exactly once.
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return;
  const watcher = await t.connect("AreaWatch");
  const join = (): Promise<BehaviorBot> => t.connect("AreaBot");
  let bot = await join();
  /** What was announced about the bot from a mark on. */
  const heard = (mark: number): string[] =>
    watcher.messages.slice(mark).filter((m) => /^AreaBot (entered|left) extzone$/.test(m));
  const expect = async (
    what: string,
    expected: readonly string[],
    act: () => Promise<void>,
  ): Promise<void> => {
    const mark = watcher.messages.length;
    await act();
    for (let i = 0; i < 100 && heard(mark).length < expected.length; i++) await t.sleep(100);
    await t.sleep(500);
    const got = heard(mark).map((m) => m.replace("AreaBot ", "").replace(" extzone", ""));
    if (got.join() !== expected.join()) {
      throw new Error(`${what}: expected [${expected.join()}], heard [${got.join()}]`);
    }
  };
  const tp = (place: string) => (): Promise<void> => t.console(`tp AreaBot ${place}`);
  try {
    await t.sleep(1000);
    await t.console("tp AreaWatch 396.5 -60 396.5");
    await t.console("fill 394 -61 394 412 -61 412 stone");
    await expect("a teleport beside the area", [], tp("396.5 -60 402.5"));

    // On foot, through the whole zone.
    await t.sleep(500);
    const start = bot.position();
    await bot.lookAtPoint(start.x + 10, start.y, start.z);
    await expect("walking through", ["entered", "left"], async () => {
      bot.setForward(true);
      for (let i = 0; i < 200 && bot.position().x < 406; i++) await t.sleep(50);
      bot.setForward(false);
    });

    // By teleports.
    await expect("a teleport into the area", ["entered"], tp("402.5 -60 402.5"));
    let mark = bot.messages.length;
    bot.chat("/inzone");
    await bot.waitForMessage("the corner is in the zone");
    if (!bot.messages.slice(mark).includes("in the zone")) {
      throw new Error("isInArea is false inside the area");
    }
    await expect("a teleport within the area", [], tp("401.5 -60 401.5"));
    await expect("a teleport out of the area", ["left"], tp("408.5 -60 402.5"));
    mark = bot.messages.length;
    bot.chat("/inzone");
    await t.sleep(500);
    if (!bot.messages.slice(mark).includes("not in the zone")) {
      throw new Error("isInArea is true outside the area");
    }

    // By leaving the server inside, and coming back.
    await expect("a second teleport into the area", ["entered"], tp("402.5 -60 402.5"));
    await expect("leaving the server", ["left"], async () => bot.disconnect());
    await expect("joining inside the area", ["entered"], async () => {
      bot = await join();
    });

    // By respawning: a death inside is no way out by itself.
    await t.console("spawnpoint AreaBot 408 -60 402");
    await expect("respawning outside", ["left"], () => t.console("kill AreaBot"));
    await t.console("spawnpoint AreaBot 402 -60 402");
    await expect("respawning inside", ["entered"], () => t.console("kill AreaBot"));

    // A reload keeps those who are inside, without another enter.
    await expect("a reload", [], () => t.console("skript-ts reload"));
  } finally {
    bot.disconnect();
    watcher.disconnect();
  }
});
