import { defineBehavior } from "../../src/behavior.js";

// Particles & fireworks (feedback D, engine-only). These are
// fire-and-forget VISUAL effects: a mineflayer bot cannot see
// particles or a firework burst, so this test asserts EXECUTION,
// not visuals — each command's follow-up broadcast proves the
// effect statement ran in the engine without errors and the
// trigger continued past it. (A statement that threw would abort
// the trigger before its broadcast.)
//
// One blind spot: the engine turns a failed particle spawn into
// a warned log line and continues, so a spawn Paper rejects
// (a data-less DUST, before the engine supplied DustOptions)
// still passes this test — the broadcast arrives either way.
// That failure mode was probed against the server log when the
// dust options were added (docs/reference/particles.md); this
// suite cannot see it.
// Under Skript mode the particles script is not deployed at all,
// so there is nothing to exercise.
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only features; see header comment
  const bot = await t.connect("ParticleBot");
  try {
    bot.chat("/particles");
    await bot.waitForMessage("particles spawned");
    bot.chat("/firework");
    await bot.waitForMessage("firework launched");
    bot.chat("/fireworkdefault");
    await bot.waitForMessage("default firework launched");
    // Shapes and animation (particleShape/animateParticles): each
    // follow-up text is unique to its command, so a message from
    // an earlier command cannot satisfy a later wait. The spiral
    // broadcast comes after the animation's waits, so this also
    // proves the frames ran in order to completion.
    bot.chat("/ring");
    await bot.waitForMessage("ring spawned");
    bot.chat("/wave");
    await bot.waitForMessage("wave spawned");
    bot.chat("/spiral");
    await bot.waitForMessage("spiral done");
    bot.chat("/dustplain");
    await bot.waitForMessage("dust spawned");
  } finally {
    bot.disconnect();
  }
});
