import { defineBehavior } from "../../src/behavior.js";

/**
 * Calm actors (examples/actorcalm.ts, engine-only). A monster stands three
 * blocks from the villager, and a villager and a player in survival three
 * blocks from the zombie. They have no AI, so only the actors act. In the
 * end the same two without `calm` show that there is something to keep calm.
 */
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return;
  const bot = await t.connect("CalmBot");
  const Z = { villager: 6300.5, zombie: 6330.5 };
  type Who = keyof typeof Z;
  const near = (who: Who, x: number, blocks: number, kind = "calm"): string =>
    `@e[tag=${kind}_${who},x=${6300.5 + x},y=-60,z=${Z[who]},distance=..${blocks}]`;
  const is = async (what: string, selector: string): Promise<void> => {
    if ((await t.entityCount(selector)) === 1) return;
    const all = "@e[tag=calm_villager]";
    throw new Error(`${what}: no ${selector} (calm villagers: ${await t.entityCount(all)})`);
  };
  /** Neither the player nor the villager next to the zombie lost a heart. */
  const unhurt = async (when: string): Promise<void> => {
    if (bot.health() !== 20) throw new Error(`${when}: the player has ${bot.health()} health`);
    await is(when, "@e[tag=calm-prey,nbt={Health:20f}]");
  };
  /** They stand still for 10 seconds, and then walk to their goal and stay there. */
  const calm = async (when: string): Promise<void> => {
    await t.waitForEntity(near("villager", 0, 0.5));
    await t.waitForEntity(near("zombie", 0, 0.5));
    await t.passTicks(200);
    await is(`${when}: the villager stays`, near("villager", 0, 0.5));
    await is(`${when}: the zombie stays`, near("zombie", 0, 0.5));
    await t.console("calmwalk");
    await t.passTicks(200);
    await is(`${when}: the villager arrives`, near("villager", 12, 1.5));
    await is(`${when}: the zombie arrives`, near("zombie", 12, 1.5));
    await unhurt(when);
  };
  /** Back to the start, in the same bodies. */
  const back = async (): Promise<void> => {
    for (const who of ["villager", "zombie"] as const) {
      await t.console(`tp @e[tag=calm_${who}] 6300.5 -60 ${Z[who]} 0 0`);
    }
  };
  const walls = async (block: string): Promise<void> => {
    for (const z of [6300, 6330]) {
      await t.console(`fill 6309 -60 ${z - 3} 6309 -58 ${z + 3} ${block}`);
    }
  };
  try {
    await t.console("difficulty easy"); // before the bot: an easy start is safe, too
    await t.console("gamemode survival CalmBot");
    await t.console("tp CalmBot 6303.5 -60 6327.5");
    await t.waitForLoaded(6290, 6290, 6320, 6340);
    const still = 'NoAI:1b,PersistenceRequired:1b,equipment:{head:{id:"iron_helmet"}}';
    await t.console(`summon zombie 6303.5 -60 6303.5 {${still},Tags:["calm-monster"]}`);
    await t.console(`summon villager 6303.5 -60 6333.5 {NoAI:1b,Tags:["calm-prey"]}`);

    await calm("at first");

    // -- A wall rises on the way: they go around it. --
    await back();
    await t.console("calmwalk");
    await t.passTicks(5);
    await walls("stone");
    await t.passTicks(250);
    await is("the villager goes around the wall", near("villager", 12, 1.5));
    await is("the zombie goes around the wall", near("zombie", 12, 1.5));
    await walls("air");

    // -- A profession stays without a workplace. --
    const smith = 'VillagerData:{profession:"minecraft:weaponsmith"}';
    await t.console(`data merge entity @e[tag=calm_villager,limit=1] {${smith}}`);
    await t.passTicks(40);
    await is("the villager is still a smith", `@e[tag=calm_villager,nbt={${smith}}]`);

    await back();
    await t.console("calmai");
    await calm("after setAi");
    await t.console("skript-ts reload");
    await calm("after a reload");
    await t.console("calmhome");
    await calm("after summonActor");

    // -- Hit, and told to attack: no more than the push of the hit. --
    await back();
    await t.console("calmattack");
    for (const [who, by] of [
      ["villager", "@e[tag=calm-monster,limit=1]"],
      ["zombie", "CalmBot"],
    ] as const) {
      await t.console(`damage @e[tag=calm_${who},limit=1] 1 minecraft:mob_attack by ${by}`);
    }
    await t.passTicks(200);
    await is("the villager that was hit", near("villager", 0, 3));
    await is("the zombie that was hit", near("zombie", 0, 3));
    await unhurt("after the hit");

    // -- Looking: the villager where it is told, though a player is near,
    // the zombie at the player. Commands see only the pitch of a head. --
    await back();
    await t.console("tp CalmBot 6303.5 -60 6300.5");
    await t.console("calmlook");
    await t.passTicks(40);
    await is("the villager looks up", "@e[tag=calm_villager,x_rotation=-90..-20]");
    await t.console("fill 6300 -60 6333 6300 -57 6333 stone");
    await t.console("tp CalmBot 6300.5 -56 6333.5");
    await t.passTicks(40);
    await is("the zombie looks up to the player", "@e[tag=calm_zombie,x_rotation=-90..-20]");

    // -- Without `calm` the one flees and the other attacks. --
    await t.console("gamemode creative CalmBot"); // the villager is to be its target
    await t.console("calmwild");
    await t.waitForNoEntity("@e[tag=calm_villager]");
    const fled = async (): Promise<number> => (
      await t.passTicks(20),
      await t.entityCount(near("villager", 0, 4, "wild"))
    );
    await t.waitUntil("the wild villager flees", fled, (n) => n === 0);
    const prey = async (): Promise<number> => (
      await t.passTicks(20),
      await t.entityCount("@e[tag=calm-prey,nbt={Health:20f}]")
    );
    await t.waitUntil("the wild zombie attacks", prey, (n) => n === 0);
  } finally {
    await t.console("calmend");
    await t.console("kill @e[tag=calm-monster]");
    await t.console("kill @e[tag=calm-prey]");
    await t.console("fill 6300 -60 6333 6300 -57 6333 air");
    await walls("air");
    await t.console("difficulty peaceful");
    bot.disconnect();
  }
});
