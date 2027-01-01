import { defineBehavior } from "../../src/behavior.js";

// The type names of the kinds that Skript calls by a name of its own,
// in both runtimes (see examples/entitytypes.ts).
const AREA = "x=650,y=-64,z=610,dx=20,dy=20,dz=20";

export default defineBehavior(async (t) => {
  const bot = await t.connect("TypeBot");

  /** Run a command on the console and compare what the program says. */
  const expectSaid = async (command: string, expected: string[]): Promise<void> => {
    const mark = bot.messages.length;
    await t.console(command);
    const said = (): string[] =>
      bot.messages.slice(mark).flatMap((line) => /^et (.*)$/.exec(line)?.[1] ?? []);
    for (let i = 0; i < 100 && said().length < expected.length; i++) await t.sleep(50);
    const lines = said();
    if (lines.join("\n") !== expected.join("\n")) {
      throw new Error(`${command} must say\n${expected.join("\n")}\nbut said\n${lines.join("\n")}`);
    }
  };
  const clear = (): Promise<unknown> => t.console(`kill @e[type=!player,${AREA}]`);

  try {
    await t.console("forceload add 650 610 670 630");
    await t.console("tp TypeBot 645.5 -60 620.5");
    const loaded = (): boolean => bot.messages.some((line) => line.includes("entitytypes: loaded"));
    for (let i = 0; i < 100 && !loaded(); i++) {
      await t.console(
        "execute if loaded 650 -60 610 if loaded 670 -60 630 run say entitytypes: loaded",
      );
      await t.sleep(100);
    }

    await expectSaid("ettypes", [
      "chest minecart: minecart",
      "command block minecart: minecart",
      "furnace minecart: minecart",
      "hopper minecart: minecart",
      "spawner minecart: minecart",
      "tnt minecart: minecart",
      "end crystal: ender crystal",
      "ender crystal: ender crystal",
      "experience bottle: bottle of enchanting",
      "bottle of enchanting: bottle of enchanting",
      "eye of ender: ender eye",
      "ender eye: ender eye",
      "large fireball: large fireball",
      "leash hitch: leash hitch",
      "lingering potion: thrown potion",
      "splash potion: thrown potion",
      "thrown potion: thrown potion",
      "pufferfish: puffer fish",
      "puffer fish: puffer fish",
      "tnt: TNT",
      "trader llama: llama",
      "llama: llama",
      "zombie horse: undead horse",
      "undead horse: undead horse",
      "zombified piglin: zombie pigmans",
      "zombie pigman: zombie pigmans",
      "zombie: zombie",
    ]);
    await clear();

    // Both names of the horse are one type; the trader llama's type is only llama.
    await expectSaid("etsame", [
      "type undead horse",
      "type zombie horse",
      "is zombie horse",
      "kept zombie horse, which is undead horse",
      "in the list with zombie horse",
      "is llama",
      "is trader llama",
      "kept llama, which is llama",
      "in the list with llama",
    ]);
    await clear();

    // Both filters mean the trader llama. It may be hurt more than once, by a fall.
    await t.console('summon trader_llama 660 -60 620 {Tags:["et"]}');
    const hurt = (line: string): boolean => bot.messages.includes(line);
    const both = (): boolean => hurt("ethurt llama llama") && hurt("ethurt trader llama");
    const mark = bot.messages.length;
    await t.console("damage @e[tag=et,limit=1] 1");
    for (let i = 0; i < 100 && !both(); i++) await t.sleep(50);
    if (!both()) {
      throw new Error(`both filters must match, but got\n${bot.messages.slice(mark).join("\n")}`);
    }
  } finally {
    bot.disconnect();
    await clear();
    // What the dead left behind.
    await t.console(`kill @e[type=!player,${AREA}]`);
    await t.console("forceload remove 650 610 670 630");
  }
});
