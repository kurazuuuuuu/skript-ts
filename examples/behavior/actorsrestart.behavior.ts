import { defineBehavior } from "../../src/behavior.js";
import { actorServer, expect, HAG, SMITH } from "./actorserver.js";

// samples: actors

// Actors (examples/actors.ts): nothing of them stays in the world, also
// after a crash. Nor does a chunk that unloads for a moment leave a
// second body.

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only feature
  const s = await actorServer(t);
  try {
    await s.boot();
    await s.loadChunk(true);

    // -- A saved copy of a body, from a structure for example, does not
    // stay. Other entities do. --
    s.send("summon villager 6012 -60 6004 {NoAI:1b,Tags:[bystander],PersistenceRequired:1b}");
    await s.until("the bystander is there", async () => (await s.count("@e[tag=bystander]")) === 1);

    s.send(
      `summon zombie 6012 -60 6005 {NoAI:1b,Tags:[copy],PersistenceRequired:1b,BukkitValues:{"skript-ts:actor":"smith"}}`,
    );
    await s.until("the copy is there", async () => (await s.count("@e[tag=copy]")) === 1);
    await s.loadAnew();
    await s.settles("the copy was loaded", "copy", 0);
    await s.settles("next to the copy", SMITH, 1);
    expect("others are left alone", await s.count("@e[tag=bystander]"), 1);

    // -- Neither lightning nor peaceful difficulty takes one away. --
    s.send("hag");
    await s.until("a hag", async () => (await s.count(`@e[tag=${HAG}]`)) === 1);
    s.send("difficulty peaceful");
    s.send("execute at @e[tag=actor-porter] run summon lightning_bolt");
    await s.settles("peaceful", HAG, 1);
    expect("the porter after lightning", await s.count("@e[type=villager,tag=actor-porter]"), 1);
    expect("nobody turned into a witch", await s.count("@e[type=witch]"), 1);

    // -- A chunk that is away for a moment. --
    for (let i = 0; i < 2; i++) {
      await s.blink(async () => expect("gone with the chunk", await s.here("smith"), false));
    }
    await s.settles("the chunk was back quickly", SMITH, 1);
    await s.blink(s.reload);
    await s.settles("a reload while the chunk was away", SMITH, 1);
    expect("the fight has ended", await s.count(`@e[tag=${HAG}]`), 0);
    await s.blink(async () => {
      s.send("actorremove smith");
      await s.here("smith"); // an answer: the command ran
    });
    await s.settles("removeActor while the chunk was away", SMITH, 0);
    s.send("hag");
    await s.until("a hag", async () => (await s.count(`@e[tag=${HAG}]`)) === 1);

    // -- The script is gone: so are its actors. --
    s.removeProgram();
    await s.reload();
    await s.settles("the script is gone", SMITH, 0);
    await s.settles("the script is gone", HAG, 0);
    s.installProgram();
    await s.reload();
    await s.settles("the script is back", SMITH, 1);

    // -- A killed server: the world was just saved, with nothing of an
    // actor in it. Without the engine there is none; with it, one. --
    s.send("hag");
    await s.until("a hag", async () => (await s.count(`@e[tag=${HAG}]`)) === 1);
    await s.ask("save-all flush", /Saved the game/);
    await s.crash();
    s.removeEngine();
    await s.boot();
    await s.until(
      "the bystander was saved",
      async () => (await s.count("@e[tag=bystander]")) === 1,
    );
    for (const tag of [SMITH, HAG, "actor-sign"]) {
      expect(`${tag} in the saved world`, await s.count(`@e[tag=${tag}]`), 0);
    }
    await s.stop();
    s.installEngine();
    await s.boot();
    await s.settles("the crash", SMITH, 1);
    await s.stop();
    await s.boot();
    await s.settles("the restart", SMITH, 1);
    expect("one sign after the restart", await s.count("@e[tag=actor-sign]"), 1);
    expect("no hag after the restart", await s.count(`@e[tag=${HAG}]`), 0);
  } finally {
    await s.close();
  }
});
