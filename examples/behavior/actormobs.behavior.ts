import { defineBehavior } from "../../src/behavior.js";
import { actorServer, expect } from "./actorserver.js";

// Actors (examples/actormobs.ts) that could vanish into something that
// is saved, and actors that appear while the scripts are reloaded.

const MOBS = ["parrot", "bee", "silverfish", "copper_golem"];

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only feature
  const s = await actorServer(t, "actormobs", 6100);
  /** One body each. Counted by type: a body that nobody knows any more has no name or tag. */
  const oneEach = async (when: string): Promise<void> => {
    for (const type of [...MOBS, "text_display"]) {
      expect(`${when}: ${type}`, await s.count(`@e[type=${type}]`), 1);
    }
  };
  try {
    await s.boot();
    s.send("gamerule spawn_mobs false");
    await s.loadChunk(true);
    await s.until("the golem is there", async () => (await s.count("@e[type=copper_golem]")) === 1);
    await oneEach("at first");

    // -- A spawn handler reloads the scripts: the other actors that were
    // about to appear do not come twice. --
    const loads = s.mark();
    s.send("actorreload");
    await s.until("two reloads", async () => s.logged("Loaded 1 script(s)", loads) === 2);
    await s.passTicks(30);
    await oneEach("after a reload while they appeared");

    // -- A block means its center; the old body goes even when the home
    // is in no world. --
    s.send("actorguest");
    await s.until("the guest is there", async () => (await s.count("@e[type=item_display]")) === 1);
    expect(
      "in the center of the block",
      await s.count("@e[type=item_display,x=6107.5,y=-59.5,z=6107.5,distance=..0.01]"),
      1,
    );
    s.send("actorguesthome");
    await s.until("the guest left", async () => (await s.count("@e[type=item_display]")) === 0);

    // -- A shoulder, a hive, stone and age tempt them; they stay. --
    const own = s.context();
    const bot = await own.connect("MobBot");
    try {
      s.send("fill 6100 -60 6100 6102 -58 6102 glass");
      s.send("fill 6101 -60 6101 6101 -59 6101 air");
      s.send("fill 6108 -61 6100 6110 -58 6102 stone hollow");
      s.send("setblock 6105 -60 6100 beehive[facing=south]");
      await own.console("gamemode survival MobBot");
      await own.console("tp MobBot 6101.5 -60 6101.5");
      s.send("tp @e[type=parrot] 6101.5 -60 6101.5");
      s.send("tp @e[type=silverfish] 6109.5 -60 6101.5");
      s.send("tp @e[type=bee] 6105.5 -59.5 6101.5");
      const tempted = s.mark();
      s.send("data modify entity @e[type=parrot,limit=1] Owner set from entity MobBot UUID");
      s.send("data merge entity @e[type=bee,limit=1] {HasNectar:1b,hive_pos:[I;6105,-60,6100]}");
      s.send(
        'data merge entity @e[type=copper_golem,limit=1] {weather_state:"oxidized",next_weather_age:1L}',
      );
      await s.passTicks(400);
      for (const name of ["parrot", "bee", "silverfish", "golem"]) {
        expect(`${name} appeared again`, s.logged(`${name} appeared`, tempted), 0);
      }
      await oneEach("in the end");
      await s.ask("execute if data block 6105 -60 6100 bees[0]", /Test failed/);

      // -- A silverfish still calls others out of the stone. --
      // Over glass: one that comes out between stones hides again at once.
      s.send("fill 6106 -56 6098 6112 -56 6104 glass");
      s.send("setblock 6109 -55 6101 infested_stone");
      s.send("damage @e[type=silverfish,limit=1] 1 minecraft:magic");
      await s.until("another silverfish", async () => (await s.count("@e[type=silverfish]")) === 2);
    } finally {
      bot.disconnect();
    }
  } finally {
    await s.close();
  }
});
