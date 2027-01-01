import { defineBehavior } from "../../src/behavior.js";

// blockchanges.ts: a plot (x 780 to 789) that buckets, pistons, TNT,
// liquids, fire, feet, brewing stands and hands cannot change, and the
// ground beside it (x 790 to 799), where they can. Runs under both
// runtimes; the texts were heard from the real Skript 2.17.1.
export default defineBehavior(async (t) => {
  const bot = await t.connect("PlotBot");
  /** Wait for these announcements, in any order, and no others (but the ones that may come, too). */
  const hear = async (
    what: string,
    expected: readonly string[],
    act: () => Promise<unknown>,
    seconds = 6,
    others: readonly string[] = [],
  ): Promise<void> => {
    const mark = bot.messages.length;
    const heard = (): string[] => [
      ...new Set(bot.messages.slice(mark).filter((m) => NEWS.test(m))),
    ];
    await act();
    const done = (): boolean => expected.every((line) => heard().includes(line));
    for (let i = 0; i < seconds * 10 && !done(); i++) await t.sleep(100);
    await t.sleep(400);
    const got = heard().filter((line) => !others.includes(line));
    if (!done() || got.length !== expected.length) {
      throw new Error(`${what}: expected [${expected.join(" | ")}], heard [${got.join(" | ")}]`);
    }
  };
  const NEWS =
    /^(broken:|broken water:|placed:|never:|frame|fill|empty|push|pull|flow|ignite|burn|plate|tripwire|a bottle) | (hits|changes|breaks) /;
  const holds = async (condition: string, what: string): Promise<void> => {
    const mark = bot.messages.length;
    await t.console(`execute if ${condition} run tellraw PlotBot "checked"`);
    for (let i = 0; i < 30 && !bot.messages.slice(mark).includes("checked"); i++) {
      await t.sleep(100);
    }
    if (!bot.messages.slice(mark).includes("checked")) throw new Error(`not so: ${what}`);
  };
  const stand = async (x: number, y = -60): Promise<void> => {
    await t.console(`tp PlotBot ${x + 0.5} ${y} 783.5 0 0`);
    await t.sleep(400);
  };
  const hold = async (item: string): Promise<void> => {
    await t.console(`item replace entity PlotBot weapon.mainhand with ${item}`);
    await t.sleep(300);
  };
  /** Use the held item on the floor (or on what lies in it). */
  const useOnFloor = (x: number) => async (): Promise<void> => {
    await bot.lookAtPoint(x + 0.5, -60.1, 785.5);
    await t.sleep(200);
    bot.activateItem();
  };
  const clean = async (): Promise<void> => {
    await t.console("fill 773 -60 778 801 -52 792 air");
    await t.console("fill 773 -61 778 801 -61 792 stone");
    await t.console("kill @e[type=item]");
    await t.sleep(300);
  };
  const [IN, OUT] = [784, 794];
  try {
    await t.sleep(1000);
    // Monsters of the night would join in.
    await t.console("difficulty peaceful");
    await t.console("time set 1000");
    await t.console("gamemode survival PlotBot");
    await t.console("clear PlotBot");
    await stand(IN);
    await clean();

    // Buckets.
    // A bucket that is not stopped also breaks or places its liquid.
    for (const [x, left, also] of [
      [IN, "water", []],
      [OUT, "air", ["broken: water", "broken water: water"]],
    ] as const) {
      await stand(x);
      await t.console(`setblock ${x} -61 785 water`);
      await hold("bucket");
      await hear(`a bucket filled at ${x}`, ["fill water by PlotBot", ...also], useOnFloor(x));
      await holds(`block ${x} -61 785 ${left}`, `the water at ${x} is ${left}`);
      await t.console(`setblock ${x} -61 785 stone`);
    }
    await stand(IN);
    await hold("lava_bucket");
    await hear("a bucket emptied in the plot", ["empty lava by PlotBot"], useOnFloor(IN));
    await holds("block 784 -60 785 air", "no lava in the plot");
    await stand(OUT);
    await hold("lava_bucket");
    await hear(
      "a bucket emptied beside it",
      ["empty lava by PlotBot", "placed: lava"],
      useOnFloor(OUT),
    );
    await holds("block 794 -60 785 lava", "lava beside the plot");
    await clean();

    // Pistons: one that pushes into the plot, and one beside it.
    await t.console("setblock 787 -60 787 sticky_piston[facing=west]");
    await t.console("setblock 786 -60 787 dirt");
    await hear("a piston in the plot", ["push dirt"], () =>
      t.console("setblock 787 -60 788 redstone_block"),
    );
    await holds("block 786 -60 787 dirt", "the dirt was not pushed");
    await clean();
    await t.console("setblock 797 -60 787 sticky_piston[facing=west]");
    await t.console("setblock 796 -60 787 dirt");
    await hear("a piston beside the plot", ["push dirt"], () =>
      t.console("setblock 797 -60 788 redstone_block"),
    );
    await holds("block 795 -60 787 dirt", "the dirt was pushed");
    await hear("and back", ["pull dirt"], () => t.console("setblock 797 -60 788 air"));
    await holds("block 796 -60 787 dirt", "the dirt was pulled");
    await clean();

    // An explosion across the border: only the plot stays.
    await stand(776);
    await t.console("fill 773 -61 778 801 -61 792 bedrock");
    await t.console("setblock 789 -60 786 dirt");
    await t.console("setblock 791 -60 786 sand");
    await hear("TNT", ["an explosion hits dirt", "an explosion hits sand"], () =>
      t.console("summon tnt 790.5 -60 786.5 {fuse:1}"),
    );
    await holds("block 789 -60 786 dirt", "the dirt in the plot is still there");
    await holds("block 791 -60 786 air", "the sand beside it is gone");
    await clean();

    // Water poured at the border stays out.
    await t.console("fill 789 -60 786 791 -60 788 glass");
    await t.console("fill 789 -60 787 790 -60 787 air");
    await hear("water", ["flow water"], () => t.console("setblock 790 -60 787 water"));
    await holds("block 789 -60 787 air", "no water in the plot");
    await clean();

    // Fire by hand.
    await stand(IN);
    await hold("flint_and_steel");
    await hear("a lighter in the plot", ["ignite air by PlotBot"], () =>
      bot.rightClick({ x: 784, y: -61, z: 785 }, ["main"]),
    );
    await holds("block 784 -60 785 air", "no fire in the plot");
    await clean();

    // Fire beside wood of the plot burns nothing there.
    await stand(776);
    await t.console("fill 789 -60 783 789 -58 787 oak_planks");
    await t.console("fill 790 -61 783 790 -61 787 netherrack");
    await t.console("gamerule random_tick_speed 200");
    await hear(
      "a fire",
      ["burn oak planks"],
      () => t.console("fill 790 -60 783 790 -60 787 fire"),
      60,
      // The fire spreads on its own as well.
      ["ignite air by <none>"],
    );
    await t.console("gamerule random_tick_speed 0");
    await holds("block 789 -60 785 oak_planks", "the wood is still there");
    await clean();

    // Feet: a plate, a tripwire, and farmland.
    for (const [x, state] of [
      [IN, "false"],
      [OUT, "true"],
    ] as const) {
      await stand(x);
      await t.console(`setblock ${x} -60 786 oak_pressure_plate`);
      await hear(`a plate at ${x}`, ["plate oak pressure plate by PlotBot"], () =>
        t.console(`tp PlotBot ${x + 0.5} -59.8 786.5`),
      );
      await holds(`block ${x} -60 786 oak_pressure_plate[powered=${state}]`, `powered=${state}`);
      await clean();
    }
    // The server only tells about a tripwire between two hooks.
    await stand(OUT);
    await t.console("setblock 792 -60 786 stone");
    await t.console("setblock 796 -60 786 stone");
    await t.console("setblock 794 -60 786 tripwire[attached=true] strict");
    await t.console("setblock 793 -60 786 tripwire_hook[facing=east,attached=true] strict");
    await t.console("setblock 795 -60 786 tripwire_hook[facing=west,attached=true] strict");
    await hear("a tripwire", ["tripwire tripwire by PlotBot"], () =>
      t.console("tp PlotBot 794.5 -60 786.5"),
    );
    await clean();
    for (const [x, left] of [
      [IN, "farmland"],
      [OUT, "dirt"],
    ] as const) {
      await stand(x);
      // Wet: dry farmland with no water near turns to dirt at its next random tick.
      await t.console(`setblock ${x} -61 786 farmland[moisture=7]`);
      // A fall tramples farmland with a chance of (fall distance - 0.5),
      // so a short hop can miss. Eight blocks always counts, and the fall
      // damage (2.5 hearts, healed back on peaceful) cannot kill.
      await hear(`a jump on farmland at ${x}`, ["player changes farmland by PlotBot"], () =>
        t.console(`tp PlotBot ${x + 0.5} -52 786.5`),
      );
      await holds(`block ${x} -61 786 ${left}`, `the farmland at ${x} is ${left}`);
      await clean();
    }

    // Brewing stands.
    const brewing =
      '{BrewTime:5s,Fuel:5b,Items:[{Slot:0b,id:"potion",count:1,components:{potion_contents:{potion:"water"}}},{Slot:3b,id:"nether_wart",count:1}]}';
    for (const [x, left] of [
      [IN, "nether_wart"],
      [OUT, "air"],
    ] as const) {
      await hear(`a brewing stand at ${x}`, ["a bottle from the brewing stand"], () =>
        t.console(`setblock ${x} -60 786 brewing_stand${brewing}`),
      );
      const wart = `items block ${x} -60 786 container.3 nether_wart`;
      await holds(
        left === "air" ? `block ${x} -60 786 brewing_stand unless ${wart}` : wart,
        `the wart at ${x}`,
      );
    }
    await clean();

    // Item frames and paintings.
    for (const [x, there, also] of [
      [IN, "if", []],
      [OUT, "unless", ["broken: item frame", "frame broken by player"]],
    ] as const) {
      await stand(x);
      await t.console(`setblock ${x} -59 786 stone`);
      await hold("item_frame");
      await hear(`a frame put up at ${x}`, ["placed: item frame", "frame placed by player"], () =>
        bot.rightClick({ x, y: -59, z: 786 }, ["main"]),
      );
      await hold("air");
      await hear(`a frame at ${x}`, ["player breaks item frame", ...also], () =>
        bot.attackEntityByName("item_frame"),
      );
      await holds(
        `block ${x} -59 786 stone ${there} entity @e[type=item_frame,x=${x},y=-59,z=785,distance=..2]`,
        `the frame at ${x}`,
      );
      await t.console("kill @e[type=item_frame]");
    }
  } finally {
    await t.console("difficulty easy");
    await t.console("gamerule random_tick_speed 0");
    await t.console("kill @e[type=item_frame]");
    bot.disconnect();
  }
});
