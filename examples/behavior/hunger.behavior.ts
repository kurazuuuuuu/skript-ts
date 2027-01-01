import { defineBehavior } from "../../src/behavior.js";

// hunger.ts (engine-only): health that a player gets back, food, exhaustion,
// and what a player is doing.
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only; there is no .sk
  const name = "HungerBot";
  const bot = await t.connect(name);
  const health = (points: number): Promise<number> =>
    t.waitUntil(
      `health ${points}`,
      () => bot.health(),
      (hp) => hp === points,
    );
  const food = (points: number): Promise<number> =>
    t.waitUntil(
      `food ${points}`,
      () => bot.food(),
      (level) => level === points,
    );
  const effect = (what: string): Promise<unknown> => t.console(`effect give ${name} ${what}`);
  /** Full health and food, with the mode off for the while. */
  const mode = async (to: string, regeneration: boolean): Promise<void> => {
    await bot.run("/hmode watch", "mode: watch");
    await t.console("gamerule natural_health_regeneration false");
    await effect("saturation 1 20");
    await effect("instant_health 1 5");
    await food(20);
    await health(20);
    await t.sleep(600); // or the next hit does not count
    await bot.run(`/hmode ${to}`, `mode: ${to}`);
    await t.console(`gamerule natural_health_regeneration ${regeneration}`);
  };
  const { x, y, z } = bot.position();
  const at = [Math.floor(x), Math.round(y), Math.floor(z)] as const;
  const cake = [at[0] + 1, at[1], at[2]] as const;
  try {
    await t.console("difficulty easy");
    await t.console(`gamemode survival ${name}`);
    await t.console(`clear ${name}`);

    // --- what food fills ------------------------------------------------
    for (const [item, fills] of [
      ["bread", "2.5"],
      ["golden_apple", "2"],
      ["stick", "not food"],
      ["bread[food={nutrition:3,saturation:1}]", "1.5"],
      ["air", "not food"],
    ] as const) {
      await t.console(`item replace entity ${name} weapon.mainhand with ${item}`);
      await bot.run("/hfood", `fills: ${fills}`);
    }

    // --- health from being full -------------------------------------------
    await mode("watch", true);
    let from = bot.mark();
    await t.console(`damage ${name} 2 mob_attack`);
    await bot.waitNew(from, "exhaust: fight");
    await bot.waitNew(from, "regain: 0.5 from satiated");
    await bot.waitNew(from, "exhaust: regen");
    await health(20);

    // Without the health, it still makes hungry; not in the mode "own".
    for (const [which, hungry] of [
      ["tired", true],
      ["own", false],
    ] as const) {
      await mode(which, true);
      await bot.run("/htired 0", "tired: 0");
      await effect("saturation 1 20"); // only full players get health back this fast
      from = bot.mark();
      await t.console(`damage ${name} 2 out_of_world`);
      await bot.waitNew(from, "regain: 0.5 from satiated");
      await bot.waitNew(from, "exhaust: regen");
      await bot.sync();
      await health(18);
      await t.console("gamerule natural_health_regeneration false");
      from = bot.mark();
      await bot.run("/hhow");
      const { msg } = await bot.waitNew(from, /^tired: /);
      if (Number(msg.slice(7)) > 0 !== hungry) throw new Error(`${which}: ${msg}`);
    }

    // --- health from a potion ----------------------------------------------
    await mode("own", false);
    for (const [times, now, points] of [
      [2, "4", 18],
      [0, "0", 10],
      [-1, "0", 10],
    ] as const) {
      await t.console(`damage ${name} 10 out_of_world`);
      await health(10);
      await bot.run(`/hpotion ${times}`, `potion: ${times}`);
      from = bot.mark();
      await effect("instant_health 1 0");
      await bot.waitNew(from, "regain: 2 from magic");
      await bot.waitNew(from, `regain: now ${now}`);
      await bot.sync();
      await health(points);
      await bot.run("/hpotion 1", "potion: 1");
      await effect("instant_health 1 5");
      await health(20);
      await t.sleep(600);
    }

    // --- food that goes down -----------------------------------------------
    await mode("watch", false);
    from = bot.mark();
    await bot.run("/htired 4.5", "tired: 4.5");
    await bot.waitNew(from, "food: -0.5");
    await food(19);
    await bot.run("/htired 100", "tired: 40");
    await food(10);
    await bot.run("/htired -1", "tired: 0");

    // --- and up -------------------------------------------------------------
    const eat = async (...said: string[]): Promise<void> => {
      await t.console(`item replace entity ${name} weapon.mainhand with bread 2`);
      await bot.expectInventoryItem("bread");
      const before = bot.mark();
      bot.activateItem();
      for (const message of said) await bot.waitNew(before, message);
      bot.deactivateItem();
      await t.waitUntil(
        "one bread left",
        () => bot.inventoryItemInfo("bread"),
        (bread) => bread?.count === 1,
      );
    };
    await eat("food: 2.5 from bread");
    await food(15);
    // A cake is a block, and there is no item in the effect either.
    await t.console(`clear ${name}`);
    await t.console(`setblock ${cake.join(" ")} cake`);
    await t.waitUntil(
      "the cake",
      () => bot.blockNameAt(...cake),
      (block) => block === "cake",
    );
    from = bot.mark();
    await bot.activateBlockAt(...cake);
    await bot.waitNew(from, "food: 1 eating");
    await food(17);
    from = bot.mark();
    await effect("saturation 1 9");
    // Only what fits.
    await bot.waitNew(from, "food: 1.5");
    await food(20);

    // A candle cake eats the same way (issue #287), plain and
    // coloured: measured on the sandbox, the first bite already
    // gives food — the candle drops, the block becomes a cake and
    // the food level rises by 2 points (foodChange 1, eating).
    // The mark is taken before that first right click, so the
    // bite checked is the candle bite itself. Draining with tired
    // first also spends the saturation, so the bot is still
    // hungry when it bites.
    for (const candleCake of ["candle_cake", "white_candle_cake"] as const) {
      from = bot.mark();
      await bot.run("/htired 4.5", "tired: 4.5");
      await bot.waitNew(from, "food: -0.5");
      await food(19);
      await bot.run("/htired 100", "tired: 40");
      await food(10);
      await t.console(`setblock ${cake.join(" ")} ${candleCake}`);
      await t.waitUntil(
        "the candle cake",
        () => bot.blockNameAt(...cake),
        (block) => block === candleCake,
      );
      from = bot.mark();
      await bot.rightClick({ x: cake[0], y: cake[1], z: cake[2] }, ["main"]);
      await bot.waitNew(from, "food: 1 eating");
      await food(12);
      await t.waitUntil(
        "the candle gone",
        () => bot.blockNameAt(...cake),
        (block) => block === "cake",
      );
      await effect("saturation 1 20");
      await food(20);
      await t.sleep(400);
    }

    // Nothing of it in the mode "own", although the bread is gone.
    await bot.run("/htired 16.5", "tired: 16.5");
    await food(16);
    await bot.run("/hmode own", "mode: own");
    await eat("food: 2 from bread");
    from = bot.mark();
    await bot.run("/htired 4.5", "tired: 4.5");
    await bot.waitNew(from, "food: -0.5");
    await bot.sync();
    await food(16);

    // --- what a player is doing ----------------------------------------------
    const doing = async (...what: string[]): Promise<void> => {
      const before = bot.mark();
      await bot.run("/hdoing", "doing: that is all");
      for (const each of ["sprints", "glides", "swims", "rides"]) {
        const message = `doing: ${each}`;
        if (what.includes(each)) await bot.waitNew(before, message);
        else await bot.expectNone(before, message);
      }
    };
    await doing();
    await t.console(`tp ${name} ${at[0] + 0.5} ${at[1]} ${at[2] + 0.5}`);
    await t.console(`setblock ${at.join(" ")} water`);
    await t.sleep(300);
    await doing("swims");
    await t.console(`setblock ${at.join(" ")} air`);
    // Teleporting makes the server recount the water around the bot;
    // standing still it can lag a tick behind the block change.
    await t.console(`tp ${name} ${at[0] + 0.5} ${at[1]} ${at[2] + 0.5}`);
    await t.sleep(600);
    await doing();
    const pig = `@e[type=pig,name=HungerPig,limit=1]`;
    await t.console(`summon pig ${at.join(" ")} {CustomName:"HungerPig",NoAI:1b}`);
    await t.console(`ride ${name} mount ${pig}`);
    await doing("rides");
    await t.console(`ride ${name} dismount`);
    await t.console(`kill ${pig}`);
    await t.console(`item replace entity ${name} armor.chest with elytra`);
    await t.console(`effect give ${name} slow_falling 30 0`);
    await t.console(`tp ${name} ${at[0] + 0.5} ${at[1] + 30} ${at[2] + 0.5}`);
    await t.sleep(500);
    await doing();
    await bot.startGliding();
    await doing("glides");
  } finally {
    bot.disconnect();
    await t.console(`setblock ${cake.join(" ")} air`);
    await t.console("gamerule natural_health_regeneration true");
    await t.console("difficulty peaceful");
  }
});
