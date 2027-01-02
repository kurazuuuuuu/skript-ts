import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { defineBehavior } from "../../src/behavior.js";

// blockwatch.ts: one onBlockChange handler keeps a plot (x 820 to 829)
// as it is, against hands, buckets, feet, pistons, TNT, beds, water,
// fire, dispensers, trees and falling sand; beside it (x 830 to 839)
// they all work. Crafters and campfires follow. Engine-only.
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return;
  // The sandbox's Paper, from the file it leaves at boot (26.x keeps
  // it under .paper/). On 26.x a hoe announces "entity" before
  // "place" (measured on 26.4.1, issue #321); on 1.21.11 it is only
  // "place". Each version is checked strictly.
  const versionFile = ["version_history.json", join(".paper", "version_history.json")]
    .map((name) => join(t.serverDir, name))
    .find((name) => existsSync(name));
  if (versionFile === undefined) throw new Error("the sandbox server left no version_history.json");
  const versionMatch = /"currentVersion":\s*"(\d+\.\d+(?:\.\d+)?)/.exec(
    readFileSync(versionFile, "utf8"),
  );
  if (versionMatch === null) throw new Error("the sandbox server left no version_history.json");
  const newerPaper = (versionMatch[1] as string).startsWith("26.");
  const bot = await t.connect("WatchBot");
  const NEWS =
    /^(break|place|bucket|piston|flow|fire|dispenser)( from .*|: .*)$|^grows: |(trample|explosion|entity): |makes |cooks /;
  /** Wait for these announcements, in any order, and no others (but the ones that may come, too). */
  const hear = async (
    what: string,
    expected: readonly string[],
    act: () => Promise<unknown>,
    { seconds = 6, others = [] }: { seconds?: number; others?: readonly string[] } = {},
  ): Promise<void> => {
    const mark = bot.messages.length;
    const all = (): string[] => bot.messages.slice(mark).filter((m) => NEWS.test(m));
    await act();
    const done = (): boolean => expected.every((line) => all().includes(line));
    for (let i = 0; i < seconds * 10 && !done(); i++) await t.sleep(100);
    await t.sleep(400);
    const got = [...new Set(all())].filter((line) => !others.includes(line));
    if (!done() || got.length !== expected.length) {
      throw new Error(`${what}: expected [${expected.join(" | ")}], heard [${got.join(" | ")}]`);
    }
  };
  const holds = async (condition: string, what: string): Promise<void> => {
    const mark = bot.messages.length;
    await t.console(`execute if ${condition} run tellraw WatchBot "checked"`);
    for (let i = 0; i < 30 && !bot.messages.slice(mark).includes("checked"); i++) {
      await t.sleep(100);
    }
    if (!bot.messages.slice(mark).includes("checked")) throw new Error(`not so: ${what}`);
  };
  /** Several console commands at once: each one alone waits a moment. */
  const run = async (...commands: readonly string[]): Promise<void> => {
    await Promise.all(commands.map((command) => t.console(command)));
  };
  /** Put the bot at x (and z), with this in its hand, and wait until it is there. */
  const stand = async (x: number, item = "air", z = 783.5, yaw = 0): Promise<void> => {
    await run(
      `tp WatchBot ${x + 0.5} -60 ${z} ${yaw} 0`,
      `item replace entity WatchBot weapon.mainhand with ${item}`,
    );
    for (let i = 0; i < 30 && Math.abs(bot.position().x - x - 0.5) > 0.4; i++) await t.sleep(100);
    await t.sleep(300);
  };
  /** Right-click the top of a block, once more if the server missed it. */
  const click =
    (x: number, y = -61) =>
    async (): Promise<void> => {
      const mark = bot.messages.length;
      for (let i = 0; i < 3 && !bot.messages.slice(mark).some((m) => NEWS.test(m)); i++) {
        await bot.rightClick({ x, y, z: 785 }, ["main"]);
        await t.sleep(300);
      }
    };
  const clean = (): Promise<void> =>
    run(
      "fill 810 -60 778 842 -48 792 air",
      "fill 810 -61 778 842 -61 792 stone",
      "kill @e[type=item]",
    );
  const [IN, OUT] = [824, 834];
  /** The same in the plot and beside it. */
  const setup = (command: (x: number) => string): Promise<void> => run(command(IN), command(OUT));
  /** Both places, with what is there afterwards. */
  const both = <T>(inside: T, outside: T): readonly (readonly [number, T])[] => [
    [IN, inside],
    [OUT, outside],
  ];
  try {
    await t.sleep(1000);
    // Monsters of the night would join in.
    await run("difficulty peaceful", "time set 1000");
    await run("gamemode survival WatchBot", "clear WatchBot");
    await stand(IN);
    await clean();

    // Hands.
    await setup((x) => `setblock ${x} -60 785 clay`);
    for (const [x, left] of both("clay", "air")) {
      await stand(x);
      for (let i = 0; i < 50 && bot.blockNameAt(x, -60, 785) !== "clay"; i++) await t.sleep(100);
      await hear(`digging at ${x}`, ["break: clay by WatchBot"], () => bot.digAt(x, -60, 785));
      await holds(`block ${x} -60 785 ${left}`, `${left} is left at ${x}`);
    }
    await clean();
    for (const [x, left] of both("air", "oak_planks")) {
      await stand(x, "oak_planks");
      await hear(`building at ${x}`, ["place: oak planks by WatchBot"], click(x));
      await holds(`block ${x} -60 785 ${left}`, `${left} is there at ${x}`);
    }
    // A bed beside the plot, with its head in it: neither half stays.
    await stand(817, "red_bed", 785.5, -90);
    await hear("a bed across the border", ["place: red bed by WatchBot"], click(819));
    await holds("block 819 -60 785 air", "no foot of a bed");
    await holds("block 820 -60 785 air", "no head of a bed");
    await clean();
    // Tools that make another block of it place that one. A hoe is
    // only "place" on 1.21.11; on 26.x it is "entity" and then
    // "place", like an axe or a shovel, and cancelling the entity
    // keeps the place from coming (measured on 26.4.1, issue #321).
    await setup((x) => `setblock ${x} -61 785 dirt`);
    for (const [x, left, heard] of [
      [
        IN,
        "dirt",
        newerPaper ? ["player entity: dirt by WatchBot"] : ["place: farmland by WatchBot"],
      ],
      [
        OUT,
        "farmland",
        newerPaper
          ? ["player entity: dirt by WatchBot", "place: farmland by WatchBot"]
          : ["place: farmland by WatchBot"],
      ],
    ] as const) {
      await stand(x, "wooden_hoe");
      await hear(`a hoe at ${x}`, heard, click(x));
      await holds(`block ${x} -61 785 ${left}`, `${left} is left at ${x}`);
    }
    await clean();

    // Buckets, before the liquid is there.
    for (const [x, left] of both("air", "lava")) {
      await stand(x, "lava_bucket");
      await hear(
        `a bucket emptied at ${x}`,
        ["bucket: air by WatchBot"],
        async () => {
          await bot.lookAtPoint(x + 0.5, -60.1, 785.5);
          await t.sleep(200);
          bot.activateItem();
        },
        { others: ["flow: air by <none>", "flow from lava"] },
      );
      await holds(`block ${x} -60 785 ${left}`, `${left} is there at ${x}`);
    }
    await clean();

    // Feet.
    for (const [x, left] of both("farmland", "dirt")) {
      // Only now: dry farmland turns into dirt on its own.
      await t.console(`setblock ${x} -61 786 farmland`);
      await hear(`a jump on farmland at ${x}`, ["player trample: farmland by WatchBot"], () =>
        t.console(`tp WatchBot ${x + 0.5} -57 786.5`),
      );
      await holds(`block ${x} -61 786 ${left}`, `${left} is left at ${x}`);
    }
    await stand(815);
    await clean();

    // Pistons beside the plot: one pushes a block into it, one only its head.
    await run("setblock 818 -60 787 piston[facing=east]", "setblock 819 -60 787 dirt");
    await hear(
      "a piston towards the plot",
      ["piston: dirt by <none>", "piston: air by <none>", "piston from piston"],
      () => t.console("setblock 818 -60 788 redstone_block"),
    );
    await holds("block 819 -60 787 dirt", "the dirt was not pushed");
    await clean();
    for (const [x, head] of [
      [819, "air"],
      [833, "piston_head"],
    ] as const) {
      await t.console(`setblock ${x} -60 787 piston[facing=east]`);
      await hear(`a piston head at ${x}`, ["piston: air by <none>", "piston from piston"], () =>
        t.console(`setblock ${x} -60 788 redstone_block`),
      );
      await holds(`block ${x + 1} -60 787 ${head}`, `${head} is before the piston at ${x}`);
    }
    // The outside piston (833) retracting with nothing to pull: its
    // head's own cell changes, so the retract is announced too (issue #304).
    await hear(
      "the plain piston retracts empty",
      ["piston: piston head by <none>", "piston from piston"],
      () => t.console("setblock 833 -60 788 air"),
    );
    await holds("block 834 -60 787 air", "the head is gone");
    await clean();

    // A sticky piston outside the plot retracting with nothing to pull
    // fires no retract event at all on 1.21.11 (measured): the head
    // goes back unannounced. The plain piston above is the empty
    // retract that does announce there. On 26.x the empty sticky
    // retract announces too, from the moving piston (measured on
    // 26.4.1).
    await run("setblock 835 -60 787 sticky_piston[facing=east]");
    await hear(
      "the sticky piston extends empty",
      ["piston: air by <none>", "piston from sticky piston"],
      () => t.console("setblock 835 -60 788 redstone_block"),
    );
    if (newerPaper) {
      await hear(
        "the sticky piston retracts empty",
        ["piston: piston head by <none>", "piston from moving piston"],
        () => t.console("setblock 835 -60 788 air"),
      );
    } else {
      const stickyMark = bot.messages.length;
      await t.console("setblock 835 -60 788 air");
      await t.sleep(800);
      if (bot.messages.slice(stickyMark).some((m) => m.startsWith("piston"))) {
        throw new Error("an empty sticky retract announced itself");
      }
    }
    await holds("block 836 -60 787 air", "the sticky head is gone");
    await clean();

    // Cancelling that empty retract stops it whole: a piston at the
    // plot edge, already extended with its head in the plot, powered
    // and then unpowered, keeps its head.
    await run(
      "setblock 819 -60 787 piston[facing=east,extended=true]",
      "setblock 820 -60 787 piston_head[facing=east]",
      "setblock 819 -60 788 redstone_block",
    );
    await t.sleep(400);
    await holds("block 820 -60 787 piston_head", "the head is in the plot");
    await hear(
      "the cancelled empty retract",
      ["piston: piston head by <none>", "piston from piston"],
      () => t.console("setblock 819 -60 788 air"),
    );
    await holds(
      "block 820 -60 787 piston_head",
      "the cancelled retract keeps the head in the plot",
    );
    await clean();

    // A sticky piston retracting: it tries to pull a block of the plot
    // back out, and the pull is stopped as a whole.
    await run("setblock 818 -60 787 sticky_piston[facing=east]", "setblock 819 -60 787 air");
    await hear(
      "a sticky piston extends",
      ["piston: air by <none>", "piston from sticky piston"],
      () => t.console("setblock 818 -60 788 redstone_block"),
    );
    await t.console("setblock 820 -60 787 dirt");
    await hear(
      "the sticky piston retracts",
      ["piston: dirt by <none>", "piston from moving piston"],
      () => t.console("setblock 818 -60 788 air"),
    );
    await holds("block 820 -60 787 dirt", "the dirt was not pulled out of the plot");
    await clean();

    // The other way round: a sticky piston outside the plot pushes a block
    // beside the plot, then pulls it back beside itself. Neither the block
    // nor where it lands (back towards the piston) is in the plot, so the
    // pull goes through — this pins the direction a retract moves its
    // blocks: computed forwards, the landing cell would be in the plot and
    // the pull would be stopped instead.
    await run("setblock 817 -60 787 sticky_piston[facing=east]", "setblock 818 -60 787 dirt");
    await hear(
      "the outside sticky piston extends",
      ["piston: dirt by <none>", "piston: air by <none>", "piston from sticky piston"],
      () => t.console("setblock 817 -60 788 redstone_block"),
    );
    await holds("block 819 -60 787 dirt", "the dirt was pushed beside the plot");
    await hear(
      "the outside sticky piston retracts",
      ["piston: dirt by <none>", "piston: air by <none>", "piston from moving piston"],
      () => t.console("setblock 817 -60 788 air"),
    );
    await holds("block 818 -60 787 dirt", "the dirt was pulled back beside the piston");
    await clean();

    // A sticky piston just outside the plot, its back to the plot edge
    // (829): it pulls a block back beside itself, and only that — the
    // cell behind it is not part of the retract, so the pull goes
    // through even though that cell is in the plot (issue #304).
    await run("setblock 830 -60 787 sticky_piston[facing=east]");
    await hear(
      "the edge sticky piston extends",
      ["piston: air by <none>", "piston from sticky piston"],
      () => t.console("setblock 830 -60 788 redstone_block"),
    );
    await t.console("setblock 832 -60 787 dirt");
    await hear(
      "the edge sticky piston retracts",
      ["piston: dirt by <none>", "piston from moving piston"],
      () => t.console("setblock 830 -60 788 air"),
      { others: ["piston: air by <none>"] },
    );
    await holds("block 831 -60 787 dirt", "the dirt was pulled back beside the piston");
    await clean();

    // An explosion across the border: only the plot stays.
    await run(
      "fill 810 -61 778 842 -61 792 bedrock",
      "setblock 829 -60 786 dirt",
      "setblock 831 -60 786 sand",
    );
    await hear("TNT", ["TNT explosion: dirt by <none>", "TNT explosion: sand by <none>"], () =>
      t.console("summon tnt 830.5 -60 786.5 {fuse:1}"),
    );
    await holds("block 829 -60 786 dirt", "the dirt in the plot is still there");
    await holds("block 831 -60 786 air", "the sand beside it is gone");
    await clean();

    // A block explosion across the border (BlockExplodeEvent): a respawn
    // anchor used in the overworld explodes, as a bed does outside its
    // own dimension (the sandbox has the one world, so the anchor is the
    // way to fire the same event here). The plot's dirt stays, the
    // anchor beside it goes.
    await run("setblock 829 -60 786 dirt", "setblock 830 -60 786 respawn_anchor[charges=4]");
    await stand(829, "glowstone", 786.5);
    await hear(
      "a block explosion",
      ["<none> explosion: dirt by <none>", "<none> explosion: stone by <none>"],
      () => bot.rightClick({ x: 830, y: -60, z: 786 }, ["main"]),
      { others: ["fire: air by <none>"] },
    );
    await holds("block 829 -60 786 dirt", "the dirt in the plot is still there");
    await holds("block 830 -60 786 air", "the anchor beside it is gone");
    await clean();

    // Water at the border stays out.
    await run("fill 829 -60 786 831 -60 788 glass", "fill 829 -60 787 830 -60 787 air");
    await hear("water", ["flow: air by <none>", "flow from water"], () =>
      t.console("setblock 830 -60 787 water"),
    );
    await holds("block 829 -60 787 air", "no water in the plot");
    await clean();

    // A lighter. Where the fire is not stopped, it is also placed.
    await setup((x) => `setblock ${x} -61 785 netherrack`);
    for (const [x, left, also] of [
      [IN, "air", []],
      [OUT, "fire", ["place: fire by WatchBot"]],
    ] as const) {
      await stand(x, "flint_and_steel");
      await hear(`a lighter at ${x}`, ["fire: air by WatchBot", ...also], click(x));
      await holds(`block ${x} -60 785 ${left}`, `${left} is there at ${x}`);
    }
    await clean();

    // Dispensers beside the plot and further away; what they throw is no change.
    const dispense = (x: number, item: string) => (): Promise<void> =>
      run(
        `setblock ${x} -60 787 dispenser[facing=east]{Items:[{Slot:0b,id:"${item}",count:1}]}`,
        `setblock ${x} -60 788 redstone_block`,
      );
    for (const [x, left] of [
      [819, "air"],
      [833, "water"],
    ] as const) {
      await hear(
        `a dispenser at ${x}`,
        ["dispenser: air by <none>", "dispenser from dispenser"],
        dispense(x, "water_bucket"),
        { others: ["flow: air by <none>", "flow from water"] },
      );
      await holds(`block ${x + 1} -60 787 ${left}`, `${left} is in front of the dispenser at ${x}`);
      await clean();
    }
    await hear("a dispenser that throws", [], dispense(819, "arrow"));
    await clean();

    // Fire burns the planks beside the plot (BlockBurnEvent). Fire
    // ticks on its own, so random_tick_speed stays as it is.
    await run("fill 831 -60 789 838 -60 789 oak_planks", "fill 831 -59 789 838 -59 789 fire");
    const burnMark = bot.messages.length;
    await t.passTicks(4000);
    // "fire: air by <none>" is fire spreading; only this one is a block burnt.
    const burned = bot.messages.slice(burnMark).includes("fire: oak planks by <none>");
    await clean();
    if (!burned) throw new Error("no fire burned a block beside the plot");

    // A birch tree beside the plot: its shape is fixed, so its
    // leaves come every time and stop at the border.
    await run("setblock 831 -61 785 dirt", "setblock 831 -60 785 birch_sapling[stage=1]");
    await stand(831, "bone_meal 64", 782.5);
    const mark = bot.messages.length;
    const grown = (): string[] => bot.messages.slice(mark).filter((m) => m.startsWith("grows: "));
    for (let i = 0; i < 150 && grown().length === 0; i++) {
      await bot.rightClick({ x: 831, y: -60, z: 785 }, ["main"]);
      await t.sleep(250);
    }
    await t.sleep(400);
    const leaves = grown();
    if (new Set(leaves).size !== leaves.length) {
      throw new Error(`a block of the tree came twice: ${leaves.join(" | ")}`);
    }
    /** A block of the tree in this column, as the console wants it. */
    const at = (x: string): string | undefined =>
      leaves
        .find((line) => line.startsWith(`grows: ${x} `))
        ?.slice("grows: ".length)
        .split(" ")
        .map((n) => Math.floor(Number(n)))
        .join(" ");
    for (const x of ["829.5", "830.5"] as const) {
      if (at(x) === undefined) {
        throw new Error(`the tree does not reach ${x}: ${leaves.join(" | ")}`);
      }
    }
    const treeHolds = async (condition: string, what: string): Promise<void> => {
      try {
        await holds(condition, what);
      } catch (err) {
        throw new Error(`${(err as Error).message}: ${leaves.join(" | ")}`);
      }
    };
    await treeHolds(`block ${at("829.5")} air`, "no leaves in the plot");
    await treeHolds(`block ${at("830.5")} birch_leaves`, "leaves beside the plot");
    await clean();

    // Falling sand lands beside the plot only.
    for (const [x, left] of both("air", "sand")) {
      await hear(`sand at ${x}`, ["falling block entity: air by <none>"], () =>
        t.console(
          `summon falling_block ${x + 0.5} -57 786.5 {BlockState:{Name:"minecraft:sand"},Time:1}`,
        ),
      );
      await holds(`block ${x} -60 786 ${left}`, `${left} is there at ${x}`);
    }
    await clean();

    // Crafters: a cancel keeps the ingredients.
    for (const [x, log] of both("if", "unless")) {
      await hear(`a crafter at ${x}`, ["crafter makes oak planks"], () =>
        run(
          `setblock ${x} -60 786 crafter{Items:[{Slot:0b,id:"oak_log",count:1}]}`,
          `setblock ${x} -60 787 redstone_block`,
        ),
      );
      await holds(
        `block ${x} -60 786 crafter ${log} items block ${x} -60 786 container.0 oak_log`,
        `the log in the crafter at ${x}`,
      );
    }
    await clean();

    // Campfires: a cancel keeps the food raw.
    for (const [x, there] of both("if", "unless")) {
      await hear(`a campfire at ${x}`, ["campfire cooks cooked beef"], () =>
        t.console(
          `setblock ${x} -60 786 campfire{Items:[{Slot:0b,id:"beef",count:1}],CookingTimes:[I;0,0,0,0],CookingTotalTimes:[I;20,0,0,0]}`,
        ),
      );
      await holds(
        `block ${x} -60 786 campfire ${there} block ${x} -60 786 campfire{Items:[{id:"minecraft:beef"}]}`,
        `the beef on the campfire at ${x}`,
      );
      // A stopped campfire asks again and again.
      if (x === IN) await t.console(`setblock ${x} -60 786 air`);
    }
    await clean();
  } finally {
    await t.console("difficulty easy");
    bot.disconnect();
  }
});
