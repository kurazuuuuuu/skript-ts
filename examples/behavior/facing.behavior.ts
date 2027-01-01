import { defineBehavior } from "../../src/behavior.js";

// facing.ts: yaw and pitch, and what a fall costs after a teleport
// with and without setFallDistance(). Runs under both runtimes.
export default defineBehavior(async (t) => {
  const bot = await t.connect("FacingBot");
  const ask = async (command: string): Promise<string> => {
    const mark = bot.messages.length;
    const fresh = (): readonly string[] => bot.messages.slice(mark);
    const done = `${command.split(" ")[0]!}: done`;
    bot.chat(`/${command}`);
    for (let i = 0; i < 80 && !fresh().includes(done); i++) await t.sleep(100);
    if (!fresh().includes(done)) throw new Error(`no answer to /${command}`);
    return fresh()
      .filter((m) => /^(facing|fall)\b/.test(m) && m !== done)
      .join(" | ");
  };
  const expect = async (command: string, want: string): Promise<void> => {
    const got = await ask(command);
    if (got !== want) throw new Error(`/${command}: expected ${want}, got ${got}`);
  };
  /** Let the bot fall from high up and bring it to the camp on the way. Has it full health after that? */
  const unhurtAfter = async (rescue: string): Promise<boolean> => {
    await t.console("effect give FacingBot instant_health 1 5");
    await t.console("execute in overworld run tp FacingBot 400.5 150 400.5");
    // Far enough to hurt whatever heals the bot before the look at it, and
    // well short of the 23 blocks that kill: it would come back unhurt.
    await t.waitUntil(
      "a fall of 10 blocks",
      () => bot.position().y,
      (y) => y > 132 && y < 140,
    );
    await ask(rescue);
    await t.sleep(700);
    const mark = bot.messages.length;
    await t.console('execute as FacingBot if entity @s[nbt={Health:20f}] run tellraw @s "unhurt"');
    await t.console('tellraw FacingBot "asked"');
    for (let i = 0; i < 50 && !bot.messages.slice(mark).includes("asked"); i++) await t.sleep(100);
    return bot.messages.slice(mark).includes("unhurt");
  };
  try {
    await t.console("difficulty peaceful");
    await t.console("gamemode survival FacingBot");
    // The floor lies in four chunks, and nothing is filled before they are there.
    await t.console("forceload add 396 396 404 404");
    await t.waitUntil(
      "the chunks of the floor",
      async () => {
        const mark = bot.messages.length;
        const corners = ["396 100 396", "404 100 396", "396 100 404", "404 100 404"];
        const loaded = corners.map((at) => `if loaded ${at}`).join(" ");
        await t.console(
          `execute in overworld ${loaded} run tellraw FacingBot "the floor is loaded"`,
        );
        await bot.sync();
        return bot.messages.slice(mark).includes("the floor is loaded");
      },
      (loaded) => loaded,
    );
    await t.console("fill 396 100 396 404 100 404 stone");
    const look = (yaw: number, pitch: number): Promise<void> =>
      t.console(`execute in overworld run tp FacingBot 400.5 101 400.5 ${yaw} ${pitch}`);
    const ahead = (block: string): Promise<void> =>
      t.console(`execute in overworld run setblock 402 101 400 ${block}`);
    await ahead("chest[facing=north]");
    await look(12.3, 30.5);
    await expect(
      "facing",
      "facing: yaw 12.3, pitch 30.5 | facing at: 12.3, 0 | facing block: 180, -0 | facing: 12.3",
    );
    await ahead("piston[facing=up]");
    // The game keeps -90; a script reads 270.
    await look(-90, -45);
    await expect(
      "facing",
      "facing: yaw 270, pitch -45 | facing at: 270, 0 | facing block: 270, -90",
    );
    await ahead("stone");
    await look(360, 90);
    await expect("facing", "facing: yaw 0, pitch 90 | facing at: 0, 0 | facing block: 0, 0");

    // Teleporting to a location with a facing turns the player to it;
    // out-of-range angles wrap and clamp as in Skript, and a location
    // without a facing reads (and teleports to) 0, 0.
    await expect("faceeast", "facing east: 270, 45");
    await expect("facewrap", "facing wrap: 40, 90");
    await expect("facenone", "facing none: 0, 0");
    await expect("faceworldnone", "facing world none: yaw 270, pitch 45 | facing world: none");
    await expect("faceloc", "facing loc: 40, 120");

    await expect("fallset 7.3", "fall: as set | fall: 7.3 | fall of a stand: 7.3");
    await expect("fallset -2", "fall: as set | fall: -2 | fall of a stand: -2");

    if (await unhurtAfter("camp")) throw new Error("a teleport should not end the fall");
    if (!(await unhurtAfter("safecamp"))) {
      throw new Error("setFallDistance(0) should save the player");
    }
  } finally {
    bot.disconnect();
    await t.console("fill 396 100 396 404 101 404 air");
    await t.console("kill @e[type=armor_stand,x=400,y=80,z=400,distance=..40]");
    await t.console("forceload remove 396 396 404 404");
    await t.console("difficulty easy");
  }
});
