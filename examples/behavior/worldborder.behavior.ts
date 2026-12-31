import { defineBehavior } from "../../src/behavior.js";

// The size and the center of a world border, in both runtimes.
export default defineBehavior(async (t) => {
  const bot = await t.connect("WallBot");
  try {
    const run = async (command: string, count: number): Promise<string[]> => {
      const mark = bot.messages.length;
      bot.chat(`/${command}`);
      const deadline = Date.now() + 15_000;
      for (;;) {
        const seen = bot.messages.slice(mark).filter((m) => m.startsWith("border "));
        if (seen.length >= count) {
          await t.sleep(600); // pace commands
          return seen.map((m) => m.slice("border ".length));
        }
        if (Date.now() > deadline) {
          throw new Error(`/${command}: expected ${count} answers; saw ${seen.join(" | ")}`);
        }
        await t.sleep(50);
      }
    };
    const expectRun = async (command: string, ...expected: string[]): Promise<void> => {
      const seen = await run(command, expected.length);
      if (seen.join() !== expected.join()) {
        throw new Error(`/${command}: expected ${expected.join()}; saw ${seen.join()}`);
      }
    };

    await t.console("worldborder center 0 0");

    const [start, half, end] = await run("wbshrink", 3);
    const size = Number(half?.replace("half way: ", ""));
    // 150, give or take a few ticks of 1.25 blocks each.
    if (start !== "start: 200" || !(size > 140 && size < 160) || end !== "end: 100") {
      throw new Error(`/wbshrink: saw ${start}, ${half}, ${end}`);
    }
    await expectRun("wbgrow", "grown: 200");
    await expectRun("wbstop", "stopped: 150");
    await expectRun("wbticks", "39 ticks: 100", "19 ticks: 200");

    await expectRun("wbsize 88.5", "size: 88.5");
    await expectRun("wbsize 0.5", "size: 1");
    await expectRun("wbsize -5", "size: 1");
    await expectRun("wbsize 100000000", "size: 59999968");

    await expectRun(
      "wbcenter",
      "center: x: 10.5, y: 0, z: -20, yaw: 0, pitch: 0 in 'world'",
      "far center: x: 29999984, y: 0, z: 0, yaw: 0, pitch: 0 in 'world'",
    );
    await expectRun(
      "wbnothing",
      "no size: 200",
      "no center: x: 0, y: 0, z: 0, yaw: 0, pitch: 0 in 'world'",
      "no time: 100",
      "no world: <none>",
    );
  } finally {
    await t.console("worldborder center 0 0");
    await t.console("worldborder set 59999968");
    bot.disconnect();
  }
});
