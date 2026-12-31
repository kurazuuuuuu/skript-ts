import {
  animateParticles,
  broadcast,
  circleCurve,
  command,
  launchFirework,
  locationOf,
  particleShape,
  player,
  script,
  spawnParticle,
  spiralCurve,
  str,
} from "../src/index.js";
import type { Script } from "../src/index.js";

// Particles & fireworks (feedback D). This script is engine-only:
// the real Skript 2.17.1 has no native particle or firework effect
// (probed — every candidate form is a parse error), so both
// statements live in the skript-ts engine jar on the Bukkit API.
// There is no .sk form of this file; the build emits only
// particles.ir.json and Skript-mode deployment skips it.
//
// Both effects are fire-and-forget visuals: the statements have
// no result and never fail a script — an unknown particle name is
// a warned no-op in the engine, and a firework option the engine
// cannot use is skipped or defaulted (see docs/reference.md).
//
// Commands:
//   /particles        flame burst + a single heart at the player
//   /firework         a large red/green flickering ball firework
//   /fireworkdefault  a firework with every option defaulted
//                     (white ball, power 1, no flicker/trail)
//   /ring             a static flame circle (particleShape)
//   /wave             a sine wave from a plain (t) => point function
//   /spiral           an animated dust spiral: rotating, growing,
//                     changing colour frame by frame (animateParticles)
//   /dustplain        a plain "DUST" spawn (the engine supplies
//                     white dust options: Paper rejects a
//                     data-less DUST spawn)
export const particlesScript: Script = script(
  command("particles", null, [
    spawnParticle("FLAME", locationOf(player()), 10),
    spawnParticle("HEART", locationOf(player())),
    broadcast(str("particles spawned")),
  ]),
  command("firework", null, [
    launchFirework(locationOf(player()), {
      power: 1,
      colors: ["#FF0000", "#00FF00"],
      type: "BALL_LARGE",
      flicker: true,
      trail: true,
    }),
    broadcast(str("firework launched")),
  ]),
  command("fireworkdefault", null, [
    launchFirework(locationOf(player())),
    broadcast(str("default firework launched")),
  ]),
  command("ring", null, [
    ...particleShape("FLAME", locationOf(player()), circleCurve(2), {
      points: 12,
      closed: true,
    }),
    broadcast(str("ring spawned")),
  ]),
  command("wave", null, [
    ...particleShape(
      "END_ROD",
      locationOf(player()),
      (t) => ({ x: t * 4 - 2, y: Math.sin(t * Math.PI * 4) * 0.5 + 1, z: 0 }),
      { points: 16 },
    ),
    broadcast(str("wave spawned")),
  ]),
  command("dustplain", null, [
    spawnParticle("DUST", locationOf(player())),
    broadcast(str("dust spawned")),
  ]),
  command("spiral", null, [
    ...animateParticles("DUST", locationOf(player()), spiralCurve(1.2, 2, 2), {
      points: 20,
      frames: 6,
      intervalTicks: 2,
      rotate: Math.PI / 6,
      scale: (t) => 0.5 + t,
      color: (_along, t) => (t < 0.5 ? "#FF8800" : "#FF0088"),
      size: 1.5,
    }),
    broadcast(str("spiral done")),
  ]),
);
