import { defineBehavior } from "../../src/behavior.js";
import { actorServer, expect } from "./actorserver.js";

/**
 * The displays of an actor (examples/actordisplays.ts, engine-only): they
 * come, move and go with the body, and there is never a second one.
 */

const GUARD = { x: 6408.5, y: -60, z: 6408.5 };
/** The chunk of the flag, which is not near that of the guard. */
const FLAG = 6348;

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return;
  const s = await actorServer(t, "actordisplays", 6408);

  const at = (x: number, y: number, z: number): string => `x=${x},y=${y},z=${z},distance=..0.01`;
  const all = (type = ""): Promise<number> => s.count(`@e[tag=ad${type && `,type=${type}`}]`);
  /** Wait until the body and everything near it stand here, and nothing anywhere else. */
  const together = async (when: string, { x, y, z } = GUARD): Promise<void> => {
    const places = [
      `@e[type=mannequin,${at(x, y, z)}]`,
      `@e[type=text_display,${at(x, y + 2.1, z)}]`,
      `@e[type=text_display,${at(x, y + 2.9, z)}]`,
      `@e[type=block_display,${at(x, y, z)}]`,
    ];
    await s.until(`${when}: the guard is at ${x} ${y} ${z} with its displays`, async () => {
      for (const place of places) if ((await s.count(place)) !== 1) return false;
      return true;
    });
    expect(`${when}: texts`, await all("text_display"), 2);
    expect(`${when}: marks`, await all("block_display"), 1);
  };
  const plate = async (): Promise<string> =>
    (await s.ask("adstate", /ad: plate=.*/)).replace(/^.*ad: plate=/, "");
  const flagChunk = async (on: boolean): Promise<void> => {
    s.send(`forceload ${on ? "add" : "remove"} ${FLAG} 6408`);
    await s.until(`the chunk of the flag is ${on ? "loaded" : "unloaded"}`, async () =>
      (await s.ask(`execute if loaded ${FLAG} -60 6408`, /Test (passed|failed)/)).endsWith(
        on ? "passed" : "failed",
      ),
    );
  };
  const flags = (want: number, when: string): Promise<void> =>
    s.until(`${when}: ${want} flag`, async () => (await all("item_display")) === want);

  try {
    await s.boot();
    s.send("gamerule spawn_mobs false");
    await s.loadChunk(true);
    await together("at first");
    expect("the text", await plate(), "Guard");
    for (const type of ["text_display", "block_display"]) {
      await s.ask(`data get entity @e[type=${type},limit=1]`, /Bukkit.persist: 0b/);
    }

    // -- It follows, also into another world. --
    s.send("tp @e[tag=ad-guard] 6412.5 -55 6404.25");
    await together("after a teleport", { x: 6412.5, y: -55, z: 6404.25 });
    s.send("execute in minecraft:the_nether run forceload add 0 0");
    s.send("execute in minecraft:the_nether run tp @e[tag=ad-guard] 4.5 100 4.5");
    await s.until("the guard is in the nether with its displays", async () => {
      const there = `execute in minecraft:the_nether if entity @e[tag=ad,x=0,y=90,z=0,dx=16,dy=30,dz=16]`;
      return (await s.ask(there, /count: \d+|Test failed/i)).endsWith("3");
    });
    expect("nothing stays behind", (await all("text_display")) + (await all("block_display")), 3);
    s.send("execute in minecraft:overworld run tp @e[tag=ad-guard] 6408.5 -60 6408.5");
    await together("back from the nether");

    // -- Another chunk comes and goes without that of the body. What was
    // changed on the display is still there. --
    await flagChunk(true);
    await flags(1, "its chunk is loaded");
    s.send("adflag");
    await s.until("a blue flag", async () =>
      (await s.ask("data get entity @e[type=item_display,limit=1] item", /data: .*/)).includes(
        "blue_banner",
      ),
    );
    await flagChunk(false);
    await flags(0, "its chunk is gone");
    s.send("adhide flag"); // not lost, either
    await flagChunk(true);
    await flags(1, "its chunk is back");
    const flag = await s.ask("data get entity @e[type=item_display,limit=1]", /data: .*/);
    for (const part of [
      /blue_banner/,
      /Bukkit.visibleByDefault: 0b/,
      /Glowing: 1b/,
      /Bukkit.persist: 0b/,
      /teleport_duration: 3/,
    ]) {
      if (!part.test(flag)) throw new Error(`the flag must have ${part}: ${flag}`);
    }

    // -- A display that something removed comes back as it was. --
    s.send("adplate Relieved");
    s.send("kill @e[type=text_display]");
    await together("after a /kill of the texts");
    expect("the changed text", await plate(), "Relieved");

    // -- Without the body nothing is left, and a new one starts anew. --
    s.send("adremove");
    await s.until("removeActor", async () => (await all()) === 0);
    await t.sleep(1200);
    expect("removeActor: still nothing", await all(), 0);
    s.send("adsummon");
    await together("summonActor");
    await flags(1, "summonActor");
    expect("the text is the first again", await plate(), "Guard");
    s.send("adsummon");
    s.send("adsummon");
    await together("summoned twice");
    await flags(1, "summoned twice");
    const killed = s.mark();
    s.send("kill @e[type=mannequin]");
    await s.until("the guard was killed", async () => s.logged("Killed", killed) > 0);
    await s.until("its displays are gone", async () => (await all()) === 0);
    await together("after the death");

    // -- The chunk of the body alone is unloaded: the flag goes, too. --
    await s.loadChunk(false);
    await flags(0, "the chunk of the guard is gone");
    await s.loadChunk(true);
    await together("the chunk is back");
    await flags(1, "the chunk is back");
    await s.loadAnew();
    await together("the chunk was loaded anew");
    await flags(1, "the chunk was loaded anew");

    // -- Reloads, and a copy from elsewhere. --
    s.send(
      `summon text_display 6408.5 -50 6408.5 {Tags:["ad"],BukkitValues:{"skript-ts:actor_display":"guard"}}`,
    );
    await s.until("the copy", async () => (await all("text_display")) === 3);
    for (let i = 0; i < 3; i++) await s.reload();
    await together("three reloads");
    await flags(1, "three reloads");

    // -- The role of an NPC: one text, and no other name over the body. --
    s.send("forceload add 6708 6408");
    const near = "x=6708.5,y=-60,z=6408.5,distance=..4,limit=1";
    await s.until(
      "the clerk is there",
      async () => (await s.count(`@e[type=text_display,${near}]`)) === 1,
    );
    const clerk = await s.ask(`data get entity @e[type=mannequin,${near}]`, /data: .*/);
    if (/CustomName/.test(clerk)) throw new Error(`the clerk must have no name: ${clerk}`);
    await s.ask(
      `data get entity @e[type=text_display,${near}] text`,
      /data: .*Clerk.*Post office.*/s,
    );
    expect("the barrel", await s.count(`@e[type=block_display,${near}]`), 1);
    s.send("forceload remove 6708 6408");

    // -- What a player sees. --
    const own = s.context();
    const bot = await own.connect("DisplayBot");
    try {
      await own.console("gamemode creative DisplayBot");
      await own.console("tp DisplayBot 6408.5 -60 6405.5 0 0");
      const sees = (what: string, texts: number): Promise<number> =>
        t.waitUntil(
          `${what}: ${texts} text(s)`,
          () => bot.countEntities("text_display"),
          (n) => n === texts,
        );
      await sees("the bubble is hidden", 1);
      await bot.activateEntityByName("mannequin");
      await sees("a click shows the bubble", 2);
      await sees("for a while", 1);
      s.send("adhide plate");
      await sees("no plate", 0);
      // Hidden also after it was replaced, and for whoever comes later.
      s.send("kill @e[type=text_display]");
      await together("hidden and killed");
      await t.sleep(300);
      await sees("still no plate", 0);
      s.send("adshow plate");
      await sees("the plate again", 1);
      await s.ask("adshow nothing", /actor 'guard' has no display 'nothing'/);
    } finally {
      bot.disconnect();
    }
  } finally {
    await s.close();
  }
});
