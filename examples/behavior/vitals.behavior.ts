import { type BehaviorBot, defineBehavior } from "../../src/behavior.js";

// vitals.ts (engine-only): a hit that takes exactly what the script says,
// temporary attribute modifiers, sprinting, and an experience bar that
// shows something else.
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only; there is no .sk
  const name = "VitalsBot";
  const connect = (): Promise<BehaviorBot> => t.connect(name);
  let bot = await connect();
  const has = async (nbt: string): Promise<boolean> =>
    (await t.entityCount(`@a[name=${name},nbt=${nbt}]`)) === 1;
  const expectNbt = async (what: string, nbt: string): Promise<void> => {
    if (!(await has(nbt))) throw new Error(`${what}: expected ${nbt}`);
  };
  /** Full health again, and old enough a last hit for the next one to count. */
  const rest = async (): Promise<void> => {
    await t.console(`effect give ${name} instant_health 1 5`);
    await t.waitUntil(
      "full health",
      () => bot.health(),
      (hp) => hp === 20,
    );
    await t.sleep(600);
  };
  /** Let the bot take damage while every hit takes `hearts`. */
  const hit = async (hearts: number, damage: string, ...said: string[]): Promise<void> => {
    await rest();
    await bot.run(`/vhit ${hearts}`, `hit: ${hearts}`);
    const from = bot.mark();
    await t.console(`damage ${name} ${damage}`);
    for (const message of said) await bot.waitNew(from, message);
  };
  const health = (points: number): Promise<number> =>
    t.waitUntil(
      `health ${points}`,
      () => bot.health(),
      (hp) => hp === points,
    );
  try {
    await t.console("difficulty easy");
    await t.console("gamerule natural_health_regeneration false");
    await t.console(`gamemode survival ${name}`);
    await t.console(`clear ${name}`);

    // --- the final damage ---------------------------------------------
    const armor = "armor.chest with diamond_chestplate";
    for (const hearts of [1.5, 0]) {
      await t.console(`item replace entity ${name} ${armor}`);
      await hit(hearts, "40 mob_attack", "hit: 20 -> 18.72", `hit: takes ${hearts}`);
      await health(20 - 2 * hearts);
      // As much as without setFinalDamage(): a quarter of the 40 points.
      await expectNbt("worn armor", '{equipment:{chest:{components:{"minecraft:damage":10}}}}');
    }
    await t.console(`item replace entity ${name} armor.chest with air`);

    // Absorption is used up although the hit takes less.
    await t.console(`effect give ${name} absorption 60 0`);
    await hit(0.5, "10 generic", "hit: 5 -> 3", "hit: takes 0.5");
    await health(19);
    await expectNbt("absorption", "{AbsorptionAmount:0.0f}");
    await t.console(`effect clear ${name} absorption`);

    // More than the damage was, and none at all.
    await hit(4, "1 generic", "hit: 0.5 -> 0.5", "hit: takes 4");
    await health(12);
    await hit(0, "10 generic", "hit: takes 0");
    await bot.sync();
    await health(20);
    await hit(-3, "10 generic", "hit: takes 0");
    await bot.sync();
    await health(20);
    // Otherwise deadly, and even /kill.
    await hit(1, "1000 generic", "hit: takes 1");
    await health(18);
    await rest();
    let from = bot.mark();
    await t.console(`kill ${name}`);
    await bot.waitNew(from, "hit: takes 1");
    await health(18);

    // All the health there is: a totem saves the player, or they die.
    await t.console(`item replace entity ${name} weapon.offhand with totem_of_undying`);
    await hit(10, "1 generic", "hit: takes 10");
    await t.waitUntil("the totem is used up", () =>
      has('{active_effects:[{id:"minecraft:regeneration"}]}'),
    );
    await t.console(`effect clear ${name}`);
    await bot.run("/vspeed boots true", "speed: 100 -> 200");
    await hit(10, "1 generic", "hit: takes 10");
    await bot.waitNew(from, new RegExp(`^${name} was killed|^${name} died`));
    await health(20);
    // A modifier outlives the player's death, and is taken away by hand.
    await bot.run("/vspeed none true", "speed: 100 -> 200");
    await bot.run("/vspeed boots false", "speed: 100 -> 100");

    // Forty hearts behind the ten on the screen. The handler for them runs
    // last and sees what the other one has set: 10 of 40 are 2.5 of 10.
    bot.disconnect();
    await t.sleep(500);
    bot = await connect();
    await rest();
    await bot.run("/vhealth", "health: 40");
    from = bot.mark();
    await t.console(`damage ${name} 1 generic`);
    await bot.waitNew(from, "health: 30");
    await health(15);
    await t.console(`clear ${name}`);

    // --- modifiers of an attribute ------------------------------------
    const speed = async (args: string, total: number): Promise<void> => {
      await bot.run(`/vspeed ${args}`, `speed: 100 -> ${total}`);
    };
    await speed("boots true", 200);
    await speed("meal true", 300);
    await speed("potion true", 350);
    await speed("dash true", 700);
    await speed("slime true", 350);
    await bot.run("/vboots 0.3", "speed: 100 -> 700");
    for (const [what, total] of Object.entries({ boots: 175, meal: 125, potion: 100, dash: 50 })) {
      await speed(`${what} false`, total);
    }
    await speed("slime false", 100);
    await speed("slime false", 100);
    // Nothing of it is saved, nor left when the player comes back.
    await speed("dash true", 200);
    if (await has('{attributes:[{modifiers:[{id:"skript-ts:dash"}]}]}')) {
      throw new Error("the modifier would be saved");
    }
    bot.disconnect();
    await t.sleep(500);
    bot = await connect();
    await speed("none true", 100);

    // --- sprinting ------------------------------------------------------
    await bot.run("/vtired false", "tired: false");
    from = bot.mark();
    bot.setSprint(true);
    await bot.waitNew(from, "sprint: starts");
    await bot.waitNew(from, "sprinting: no");
    await bot.run("/vsprint", "sprinting: yes");
    from = bot.mark();
    bot.setSprint(false);
    await bot.waitNew(from, "sprint: ends");
    await bot.waitNew(from, "sprinting: yes");
    await bot.run("/vsprint", "sprinting: no");
    await bot.run("/vtired true", "tired: true");
    from = bot.mark();
    bot.setSprint(true);
    await bot.waitNew(from, "sprint: starts");
    await bot.run("/vsprint", "sprinting: no");
    bot.setSprint(false);

    // --- the experience bar -----------------------------------------------
    const bar = (progress: number, level: number): Promise<unknown> =>
      t.waitUntil(
        `a bar of ${progress} and ${level}`,
        () => bot.shownExperience(),
        (seen) => Math.abs(seen.progress - progress) < 0.01 && seen.level === level,
      );
    await t.console(`experience set ${name} 0 points`);
    await t.console(`experience set ${name} 5 levels`);
    await bar(0, 5);
    await bot.run("/vbar 0.25 42", "bar: real level 5");
    await bar(0.25, 42);
    await bot.run("/vbar 7 -3", "bar: real level 5");
    await bar(1, 0);
    // The real one comes back when it changes, and not before.
    await t.sleep(1000);
    await bar(1, 0);
    await t.console(`experience add ${name} 5 points`);
    await bar(5 / 17, 5);
    await bot.run("/vbar 0.5 1", "bar: real level 5");
    await bar(0.5, 1);
    await bot.run("/vbarend", "bar: end");
    await bar(5 / 17, 5);
  } finally {
    bot.disconnect();
    await t.console("gamerule natural_health_regeneration true");
    await t.console("difficulty peaceful");
  }
});
