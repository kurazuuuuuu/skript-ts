import { defineBehavior } from "../../src/behavior.js";
import type { BehaviorBot } from "../../src/behavior.js";

// Entities, blocks and players, connected or not, where another kind
// of value is expected, in both runtimes (see examples/conversions.ts).
export default defineBehavior(async (t) => {
  const bot = await t.connect("ConvBot");
  let guest: BehaviorBot | null = null;

  /** Run a command, as the bot or on the console, and compare what the program says. */
  const expectSaid = async (command: string, expected: (string | RegExp)[]): Promise<void> => {
    const mark = bot.messages.length;
    if (command.startsWith("/")) bot.chat(command);
    else await t.console(command);
    const said = (): string[] =>
      bot.messages.slice(mark).flatMap((line) => /^cv (?!hello)(.*)$/.exec(line)?.[1] ?? []);
    for (let i = 0; i < 100 && said().length < expected.length; i++) await t.sleep(50);
    const lines = said();
    const same = (want: string | RegExp, i: number): boolean =>
      typeof want === "string" ? lines[i] === want : want.test(lines[i] ?? "");
    if (lines.length !== expected.length || !expected.every(same)) {
      throw new Error(`${command} must say\n${expected.join("\n")}\nbut said\n${lines.join("\n")}`);
    }
    await t.console("kill @e[tag=cv]");
  };

  try {
    await t.console("op ConvBot");
    await t.console("forceload add 616 616 634 624");
    await t.console("tp ConvBot 632.5 -60 620.5");
    const loaded = (): boolean => bot.messages.some((line) => line.includes("conversions: loaded"));
    for (let i = 0; i < 100 && !loaded(); i++) {
      await t.console(
        "execute if loaded 616 -60 616 if loaded 634 -60 624 run say conversions: loaded",
      );
      await t.sleep(100);
    }
    await t.console("fill 616 -61 616 634 -61 624 stone");
    await t.console("fill 616 -60 616 634 -56 624 air");

    const sounds = bot.soundPackets().length;
    await expectSaid("cvplace", [
      "cow at 623 -60 620",
      "chest at 626.5 -59.5 620.5",
      "shifted 624",
      "block glass, above air",
      "zombie to cow 623",
      "zombie to chest 626.5 in world",
      "not spawned",
    ]);
    const rang = (): boolean =>
      bot
        .soundPackets()
        .slice(sounds)
        .some((sound) => sound.x === 626.5);
    for (let i = 0; i < 50 && !rang(); i++) await t.sleep(50);
    if (!rang()) throw new Error("the bell must ring at the center of the chest");

    await expectSaid("cvitems", [
      "hands iron sword, shield",
      "chest 2 dirts, 2",
      "cow 0, nothing 0",
      "amount 1, item 1",
      // In Skript it changes with the server start.
      t.mode === "engine" ? "air 1" : /^air [01]$/,
    ]);
    await t.console("setblock 630 -60 623 chest[facing=north,type=left]");
    await t.console("setblock 631 -60 623 chest[facing=north,type=right]");
    await expectSaid("cvchests", ["has 3", "has none", "holds", "single 3", "double 5"]);
    const dropped = (): boolean => bot.messages.some((m) => m.includes("conversions: dropped"));
    for (let i = 0; i < 100 && !dropped(); i++) {
      await t.console(
        'execute positioned 626.5 -59.5 620.5 if entity @e[type=item,distance=..5,nbt={Item:{id:"minecraft:emerald"}}] run say conversions: dropped',
      );
      await t.sleep(100);
    }
    if (!dropped()) throw new Error("the emerald must drop at the chest");
    await t.console("kill @e[type=item,x=616,y=-64,z=616,dx=18,dy=10,dz=8]");
    await t.console("setblock 626 -60 620 chest[facing=west]");
    await t.console("tp ConvBot 632.5 -60 620.5 90 0");
    await t.sleep(300);
    await expectSaid("/cvfront", [
      "front 631.5 -59.5 620.5",
      "behind 634.5 -59.5 620.5",
      "chest front 625.5 -59.5 620.5",
    ]);
    bot.chat("/cvopen");
    await bot.waitForWindow();
    // The contents can come a moment after the window.
    const inside = (): string | undefined => bot.windowSlotItem(3)?.name;
    for (let i = 0; i < 40 && inside() !== "dirt"; i++) await t.sleep(50);
    if (inside() !== "dirt") {
      throw new Error(`the chest must open, but slot 3 of ${bot.windowTitle()} has ${inside()}`);
    }
    bot.closeWindow();

    await expectSaid("/cvnames", [
      "named <Boss>",
      "named visible",
      "name Boss",
      "empty <>",
      "empty visible",
      "cleared none",
      "cleared hidden",
      "numbered Mob 1",
      // The one difference: Skript has a value that is only readable
      // when it is sent alone.
      t.mode === "engine" ? "cow is Cow" : /^cow is .*entity\.minecraft\.cow/,
      "no value none",
      "no value hidden",
      "uuid 36",
      "world world",
      "player ConvBot",
      "player Nick, account ConvBot",
      "player Nick",
      "player ConvBot",
    ]);

    // -- A player given as an offline player, first connected. --
    guest = await t.connect("ConvGuest");
    await t.console("op ConvGuest");
    await t.console("clear ConvGuest");
    await t.console("give ConvGuest dirt 3");
    await t.console("gamemode adventure ConvGuest");
    await t.console("tp ConvGuest 629.5 -60 620.5");
    await t.sleep(300);
    const greeted = guest.waitForMessage("cv hello");
    greeted.catch(() => {}); // reported below, after what the program says
    await expectSaid("cvplayer ConvGuest", [
      "place 629.5 in world",
      "health 10, dirt 3",
      "argument 10 adventure",
      "op",
      "zombie 629.5",
      "block glass",
      "done",
    ]);
    await greeted;
    guest.disconnect();
    for (let i = 0; i < 50 && bot.countEntities("player") > 0; i++) await t.sleep(100);
    await expectSaid("cvplayer ConvGuest", [
      "place 629.5 in world",
      "health <none>, dirt 0",
      "argument <none> <none>",
      "op",
      "zombie 629.5",
      "block glass",
      "done",
    ]);
    await expectSaid("cvplayer ConvNever", [
      "place <none> in <none>",
      "health <none>, dirt 0",
      "argument <none> <none>",
      "no op",
      "zombie 620",
      "block <none>",
      "done",
    ]);
  } finally {
    guest?.disconnect();
    bot.disconnect();
    await t.console("kill @e[tag=cv]");
    await t.console("forceload remove 616 616 634 624");
  }
});
