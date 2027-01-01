import { defineBehavior, type BehaviorBot } from "../../src/behavior.js";

// Particles & fireworks (feedback D, engine-only). These are
// fire-and-forget VISUAL effects, so this suite asserts on the
// `world_particles` packets the bot actually receives — types,
// positions, speeds, counts and dust colours — not just that the
// trigger continued past the effect statements. (Under Skript
// mode the particles script is not deployed at all.)
//
// Packet facts probed on the sandbox (Paper 1.21.11, engine):
// the plain spawnParticle call sends velocityOffset (Bukkit's
// `extra`) 1, so FLAME/END_ROD particles fly off in random
// directions; particleShape/animateParticles pin it to 0, so
// shapes hold together. A data-less DUST spawn is rejected by
// Paper (missing DustOptions), which the engine now supplies.

interface TrailData {
  target: { x: number; y: number; z: number };
  colour: number;
  duration: number;
}

interface ParticlePacket {
  type: string;
  x: number;
  y: number;
  z: number;
  speed: number;
  amount: number;
  color?: number;
  scale?: number;
  trail?: TrailData;
}

/** A packet plus the bot's position when its command was sent (the effect centre for player-centred shapes). */
interface CenteredPacket extends ParticlePacket {
  center: { x: number; y: number; z: number };
}

interface RawParticleData {
  x?: number;
  y?: number;
  z?: number;
  velocityOffset?: number;
  amount?: number;
  particle?: {
    type?: string;
    data?: {
      color?: number;
      scale?: number;
      target?: { x: number; y: number; z: number };
      duration?: number;
    };
  };
}

/** Collect world_particles packets off the raw client (the wrapper keeps no particle log; this stays suite-local). */
function watchParticles(bot: BehaviorBot): ParticlePacket[] {
  const packets: ParticlePacket[] = [];
  const raw = (
    bot as unknown as {
      bot: { _client: { on(ev: string, fn: (p: RawParticleData) => void): void } };
    }
  ).bot;
  if (raw?._client === undefined) {
    throw new Error("particles suite: cannot reach the raw client to watch packets");
  }
  raw._client.on("world_particles", (p) => {
    packets.push({
      type: typeof p.particle?.type === "string" ? p.particle.type : "",
      x: p.x ?? 0,
      y: p.y ?? 0,
      z: p.z ?? 0,
      speed: p.velocityOffset ?? -1,
      amount: p.amount ?? 0,
      color: p.particle?.data?.color,
      scale: p.particle?.data?.scale,
      ...(p.particle?.type === "trail" && p.particle.data?.target !== undefined
        ? {
            trail: {
              target: p.particle.data.target,
              colour: p.particle.data.color ?? -1,
              duration: p.particle.data.duration ?? -1,
            },
          }
        : {}),
    });
  });
  return packets;
}

const distance = (
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * Split received packets into frames of `perFrame` packets, in
 * arrival (statement) order, dropping a trailing partial frame.
 * Count-based on purpose: arrival times must never decide frame
 * boundaries, or a server hiccup that batches frames together
 * flakes the test.
 */
export function chunkFrames<T>(packets: readonly T[], perFrame: number): T[][] {
  const frames: T[][] = [];
  for (let i = 0; i + perFrame <= packets.length; i += perFrame) {
    frames.push(packets.slice(i, i + perFrame));
  }
  return frames;
}

function check(cond: boolean, what: string): void {
  if (!cond) throw new Error(`particles: ${what}`);
}

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only features; see header comment
  const bot = await t.connect("ParticleBot");
  try {
    const packets = watchParticles(bot);

    // Run one command, wait for ITS unique follow-up broadcast
    // (sent after the effect), then take only the packets that
    // arrived from this command on.
    const run = async (cmd: string, doneText: string): Promise<CenteredPacket[]> => {
      const from = packets.length;
      const center = bot.position();
      bot.chat(cmd);
      await bot.waitForMessage(doneText);
      await sleep(300);
      return packets.slice(from).map((p) => ({ ...p, center }));
    };

    // /particles: the plain statements keep Bukkit's default
    // speed (velocityOffset 1) — unchanged, by design.
    const plain = await run("/particles", "particles spawned");
    const flames = plain.filter((p) => p.type === "flame");
    check(flames.length >= 1, `/particles sent no flame packets (${flames.length})`);
    check(
      flames.every((p) => p.speed === 1),
      `/particles flame speed should stay Bukkit-default 1, got ${flames.map((p) => p.speed).join(",")}`,
    );

    // /ring: 12 flame points on a radius-2 circle around the
    // player, held still (speed 0), tips at the player's height.
    const ring = await run("/ring", "ring spawned");
    const ringFlames = ring.filter((p) => p.type === "flame");
    check(ringFlames.length >= 10, `/ring sent ${ringFlames.length} flame packets, want >= 10`);
    for (const p of ringFlames) {
      const d = Math.hypot(p.x - p.center.x, p.z - p.center.z);
      check(d > 1.7 && d < 2.3, `/ring packet at horizontal distance ${d.toFixed(2)}, want ~2`);
      check(
        Math.abs(p.y - p.center.y) < 0.6,
        `/ring packet y off by ${(p.y - p.center.y).toFixed(2)}`,
      );
      check(p.speed === 0, `/ring packet speed ${p.speed}, want 0 (shape must hold together)`);
    }

    // /wave: end rods along the sine wave (y between +0.5 and +1.5 over the player).
    const wave = await run("/wave", "wave spawned");
    const rods = wave.filter((p) => p.type === "end_rod");
    check(rods.length >= 14, `/wave sent ${rods.length} end_rod packets, want >= 14`);
    check(
      rods.every((p) => p.speed === 0),
      `/wave packet speed should be 0, got ${rods.map((p) => p.speed).join(",")}`,
    );
    const waveY = rods.map((p) => p.y - p.center.y);
    check(
      Math.min(...waveY) > 0.3 && Math.max(...waveY) < 1.7,
      `/wave heights ${Math.min(...waveY).toFixed(2)}..${Math.max(...waveY).toFixed(2)}, want within 0.5..1.5`,
    );

    // /spiral: 6 frames of dust, 20 points per frame in statement
    // order. Frames are chunked by COUNT, never by arrival time:
    // a lagging server can deliver several frames in one burst,
    // and a time-gap split would merge them and flake. The first
    // point of frame k sits at angle k*30deg (rotate PI/6 per
    // frame) with radius 1.2*(0.5+k/5) (scale grows), orange then
    // pink, scale 1.5 throughout.
    const spiral = await run("/spiral", "spiral done");
    const dust = spiral.filter((p) => p.type === "dust");
    check(dust.length >= 100, `/spiral sent ${dust.length} dust packets, want >= 100`);
    check(
      dust.every((p) => p.speed === 0),
      `/spiral dust speed should be 0`,
    );
    check(
      dust.every((p) => p.scale === 1.5),
      `/spiral dust scale should be 1.5`,
    );
    const bursts = chunkFrames(dust, 20);
    check(bursts.length >= 5, `/spiral arrived in ${bursts.length} frame bursts, want >= 5`);
    const first = (bursts[0] as CenteredPacket[])[0] as CenteredPacket;
    const last = (bursts[bursts.length - 1] as CenteredPacket[])[0] as CenteredPacket;
    const angleOf = (p: CenteredPacket): number => Math.atan2(p.z - p.center.z, p.x - p.center.x);
    let turned = Math.abs(angleOf(last) - angleOf(first));
    if (turned > Math.PI) turned = 2 * Math.PI - turned;
    check(
      Math.abs(turned - (5 * Math.PI) / 6) < 0.4,
      `/spiral first point turned ${turned.toFixed(2)} rad over the animation, want ~${((5 * Math.PI) / 6).toFixed(2)}`,
    );
    const rFirst = Math.hypot(first.x - first.center.x, first.z - first.center.z);
    const rLast = Math.hypot(last.x - last.center.x, last.z - last.center.z);
    check(
      rFirst > 0.4 && rFirst < 0.9 && rLast > 1.5 && rLast < 2.1,
      `/spiral first-point radius grows ${rFirst.toFixed(2)} -> ${rLast.toFixed(2)}, want ~0.6 -> ~1.8`,
    );
    check(
      first.color === 0xff8800,
      `/spiral first frame color ${String(first.color)}, want orange`,
    );
    check(last.color === 0xff0088, `/spiral last frame color ${String(last.color)}, want pink`);

    // /guide: the player who typed it gets the two trails and the
    // circle; somebody next to them gets nothing.
    const other = await t.connect("Bystander");
    try {
      const seen = watchParticles(other);
      const apart = distance(other.position(), bot.position());
      check(apart < 30, `the bystander stands ${apart.toFixed(0)} blocks away, too far to compare`);
      const guide = await run("/guide", "guide shown");
      check(
        guide.filter((p) => p.type === "trail").length === 2,
        `/guide sent ${guide.filter((p) => p.type === "trail").length} trail packets, want 2`,
      );
      // The trails carry their data: gold, 20 ticks staying at the
      // player and 30 ticks gliding two blocks up.
      const trails = guide.filter((p) => p.type === "trail");
      check(
        trails.every((p) => p.trail?.colour === 0xffd060),
        `/guide trail colours ${trails.map((p) => String(p.trail?.colour)).join(",")}, want gold`,
      );
      const stay = trails.find((p) => p.trail?.duration === 20);
      const climb = trails.find((p) => p.trail?.duration === 30);
      check(
        stay !== undefined && climb !== undefined,
        "/guide trail durations should be 20 and 30",
      );
      const flat = (p: CenteredPacket): number =>
        Math.hypot((p.trail?.target.x ?? 0) - p.center.x, (p.trail?.target.z ?? 0) - p.center.z);
      check(
        stay !== undefined &&
          flat(stay) < 0.6 &&
          Math.abs((stay.trail?.target.y ?? 0) - stay.center.y) < 0.6,
        "/guide staying trail should target the player",
      );
      check(
        climb !== undefined &&
          flat(climb) < 0.6 &&
          (climb.trail?.target.y ?? 0) - climb.center.y > 1.4 &&
          (climb.trail?.target.y ?? 0) - climb.center.y < 2.6,
        "/guide climbing trail should target two blocks up",
      );
      check(guide.filter((p) => p.type === "flame").length === 8, "/guide should send 8 flames");
      await run("/ring", "ring spawned");
      await sleep(300);
      check(
        seen.every((p) => p.type !== "trail"),
        "the bystander saw the trail that was for the other player",
      );
      check(
        seen.filter((p) => p.type === "flame").length === 12,
        `the bystander saw ${seen.filter((p) => p.type === "flame").length} flames, want the 12 of /ring`,
      );

      // /guide-none: a `to` holding no player shows the spawn to
      // nobody — not even the player standing at it — and the
      // command still finishes (its broadcast arrived).
      const none = await run("/guide-none", "guide none shown");
      check(
        none.filter((p) => p.type === "flame").length === 0,
        "/guide-none should send no flames to anyone",
      );

      // /guide-far: the only viewer stands over 512 blocks from
      // the place, so they get nothing either — the command
      // still finishes, and the bystander still sees nothing new.
      const far = await run("/guide-far", "guide far shown");
      check(
        far.filter((p) => p.type === "flame").length === 0,
        "/guide-far should send no flames to the far player",
      );
      await sleep(300);
      check(
        seen.filter((p) => p.type === "flame").length === 12,
        "the bystander saw flames from /guide-none or /guide-far",
      );
    } finally {
      other.disconnect();
    }

    // /dustplain: one white dust particle at the player, size 1.
    const plainDust = await run("/dustplain", "dust spawned");
    const whites = plainDust.filter((p) => p.type === "dust");
    check(whites.length >= 1, `/dustplain sent no dust packets`);
    const w = whites[0] as CenteredPacket;
    check(w.color === 0xffffff, `/dustplain color ${String(w.color)}, want white (0xffffff)`);
    check(w.scale === 1, `/dustplain scale ${String(w.scale)}, want 1`);
    check(w.speed === 0, `/dustplain speed ${w.speed}, want 0`);
    check(
      Math.hypot(w.x - w.center.x, w.z - w.center.z) < 0.6,
      `/dustplain packet leaves the player by ${Math.hypot(w.x - w.center.x, w.z - w.center.z).toFixed(2)}`,
    );

    bot.chat("/firework");
    await bot.waitForMessage("firework launched");
    bot.chat("/fireworkdefault");
    await bot.waitForMessage("default firework launched");
  } finally {
    bot.disconnect();
  }
});
