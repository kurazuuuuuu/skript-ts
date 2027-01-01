import { defineBehavior } from "../../src/behavior.js";
import { actorServer, expect, HAG, SMITH } from "./actorserver.js";

// Actors (examples/actors.ts): always one body per id, whatever happens
// to its chunk and the scripts.

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only feature
  const s = await actorServer(t);
  try {
    await s.boot();

    // -- A home: there with the chunk, gone with it. --
    expect("no body before the chunk is loaded", await s.here("smith"), false);
    await s.loadChunk(true);
    await s.settles("the chunk is loaded", SMITH, 1);
    expect("actor(id) finds it", await s.here("smith"), true);
    expect("the display actor", await s.count("@e[type=text_display,tag=actor-sign]"), 1);
    const at = "@e[type=mannequin,x=6008.5,y=-60,z=6008.5,distance=..0.01,y_rotation=180]";
    expect("place and direction", await s.count(at), 1);
    const data = await s.ask(
      `data get entity @e[tag=${SMITH},limit=1]`,
      /has the following entity data: .*/,
    );
    for (const part of [/name: "jeb_"/, /Bukkit.persist: 0b/, /iron_pickaxe/, /Invulnerable: 1b/]) {
      if (!part.test(data)) throw new Error(`smith must have ${part}: ${data}`);
    }
    // Not even when something, such as setDisplay(), wants to save it.
    s.send(`data merge entity @e[tag=${SMITH},limit=1] {"Bukkit.persist":1b}`);
    await s.passTicks(20);
    await s.ask(`data get entity @e[tag=${SMITH},limit=1]`, /Bukkit.persist: 0b/);
    expect("removed by its own handler", await s.count("@e[tag=actor-grump]"), 0);
    await s.loadAnew();
    await s.settles("the chunk was loaded again", SMITH, 1);

    // -- A click finds out who it is. --
    const own = s.context();
    const bot = await own.connect("ActorBot");
    try {
      await own.console("gamemode creative ActorBot");
      await own.console("tp ActorBot 6009.5 -60 6010.5");
      const greeted = bot.waitForMessage(/Smith: What will it be\?/);
      await bot.activateEntityByName("mannequin");
      await greeted;
      await own.console("item replace entity ActorBot weapon.mainhand with water_bucket");
      await own.passTicks(10);
      await bot.activateEntityByName("cod");
      await own.passTicks(10);
      expect("the fish stays out of the bucket", await s.count("@e[tag=actor-koi]"), 1);

      // -- Summoned where no chunk is loaded: there at once, and it
      // stays with the player. --
      const awaited = bot.waitForMessage(/The hag awaits you/);
      bot.chat("/haglair");
      await awaited;
      await s.settles("summoned far away", HAG, 1);
    } finally {
      bot.disconnect();
    }
    await s.settles("everyone left the lair", HAG, 0);

    // -- /kill: it comes back, and only once. --
    await s.ask(`kill @e[tag=${SMITH}]`, /Killed/);
    expect("actor(id) after /kill", await s.here("smith"), false);
    await s.settles("/kill", SMITH, 1);

    // -- removeActor(): it stays away until it is summoned. --
    s.send("actorremove smith");
    await s.settles("removeActor", SMITH, 0);
    await s.loadAnew();
    await s.settles("removeActor and a new chunk", SMITH, 0);
    await s.loadChunk(false);
    await t.sleep(3000);
    await s.ask("actorsummon smith", /smith appeared/); // also without the chunk
    await s.loadChunk(true);
    await s.settles("summonActor", SMITH, 1);
    s.send("actorsummon smith");
    await s.settles("summonActor again", SMITH, 1);

    // -- A reload replaces it; removeActor() is forgotten. --
    s.send("actorremove smith");
    for (let i = 0; i < 3; i++) await s.reload();
    await s.settles("three reloads", SMITH, 1);
    expect("one sign", await s.count("@e[tag=actor-sign]"), 1);

    // -- No home: from the summons to the end. --
    expect("no hag yet", await s.count(`@e[tag=${HAG}]`), 0);
    await s.ask("actorsummon hag", /actor 'hag' has no home/);
    await s.ask("actorsummon nobody", /no actor 'nobody' is defined/);
    s.send("hag");
    s.send("hag");
    await s.settles("two summonses", HAG, 1);
    await s.ask(`kill @e[tag=${HAG}]`, /the hag has fallen/);
    await s.settles("the hag died", HAG, 0);
    s.send("hag");
    await s.settles("a new fight", HAG, 1);
    await s.loadAnew();
    await s.settles("the chunk of the fight unloaded", HAG, 0);
    s.send("hag");
    await s.settles("one more fight", HAG, 1);
    await s.reload();
    await s.settles("a reload ends the fight", HAG, 0);
  } finally {
    await s.close();
  }
});
