import type { Expr, LocationExprInput, Stmt } from "../../ast.js";
import { withLoc } from "../../builder.js";
import { wait } from "../control/api.js";
import { offsetLocation } from "../world/api.js";
import type { FireworkType } from "./ast.js";
import type { CurveInput, Vec3Like } from "./curves.js";
import { sampleCurve } from "./curves.js";

export type { FireworkType } from "./ast.js";
export type { CurveInput, CurveLike, SampleCurveOptions, Vec3Like } from "./curves.js";
export {
  bezierCurve,
  catmullRomCurve,
  circleCurve,
  fibonacciSphere,
  lineCurve,
  sampleCurve,
  spiralCurve,
} from "./curves.js";

// ---------------------------------------------------------------------------
// Engine builtins (particles & fireworks, feedback D): fire-and-
// forget visual effects, executed natively on the Bukkit API.
//
// The coordinator probed the real Skript 2.17.1 in the sandbox:
// it has NO native particle or firework effect — `show 10 of
// flame at ...`, `draw ...` and `launch firework at ...` are all
// parse errors there. These two statements are therefore engine
// builtins like the addon slices: a script using either deploys
// as IR only, and the .sk emitter refuses them.
//
// - spawnParticle takes the Bukkit Particle enum name as a plain
//   string ("FLAME", "HEART", "CRIT_PORTAL", ...). The builder
//   validates only the SHAPE — uppercase snake case — because the
//   enum's membership is a server-version fact, not a builder
//   fact: the engine resolves the name with Particle.valueOf
//   inside a guard, and an unknown (but well-shaped) name logs a
//   warning and does nothing — it never crashes the script. The
//   count is a builder-level number, default 1; the engine treats
//   a count of 0 or less as a no-op. The location is any location-
//   valued expression (a location, a block, an entity — the
//   engine's usual at-position coercion).
// - launchFirework spawns a Firework entity at the location and
//   applies one FireworkEffect built from the options: the colors
//   are "#RRGGBB" hex strings (an unparseable color is skipped
//   engine side; no colors at all yields a default white), the
//   type is one of the FireworkEffect.Type names (default
//   "BALL"), flicker / trail are the effect flags, and power is
//   the flight power (default 1, clamped by the engine to >= 0).
//   All options are builder-level literals, validated here:
//   a bad hex string, an unknown type or a non-finite power is a
//   RangeError at build time.
// ---------------------------------------------------------------------------

const PARTICLE_NAME_PATTERN: RegExp = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/;

function requireParticleName(particle: string): string {
  if (typeof particle !== "string" || !PARTICLE_NAME_PATTERN.test(particle)) {
    throw new RangeError(
      `particle name must be an uppercase snake-case Bukkit Particle enum name, got ${String(particle)}`,
    );
  }
  return particle;
}

/** The dust look of a "DUST" spawn: a "#RRGGBB" color and a particle size (1 by default on the engine). */
export interface DustStyle {
  /** The color as a "#RRGGBB" hex string. */
  color: string;
  /** The particle size; a finite number, 0 or more. */
  size?: number;
}

/** Where a "TRAIL" particle goes, and how it looks. */
export interface TrailStyle {
  /** The place it glides to, in a straight line. The same place as the spawn keeps it where it is. */
  target: LocationExprInput;
  /** The color as a "#RRGGBB" hex string. */
  color: string;
  /** How long it takes, and lasts, in ticks: a whole number, 1 or more. */
  ticks: number;
}

/** The optional settings of spawnParticle beyond name, place and count. */
export interface SpawnParticleOptions {
  /** Dust color/size, applied only when the particle is "DUST" (ignored otherwise). */
  dust?: DustStyle;
  /**
   * Initial speed (Bukkit's `extra`): particles fly off in random
   * directions at about this speed. Absent keeps the engine's
   * plain call, whose default speed is 1 — particles scatter
   * instead of staying at the place. 0 keeps them at the place.
   */
  speed?: number;
  /**
   * Random spread around the place, applied to each axis (Bukkit's
   * offset): the client displaces each particle by a Gaussian
   * random times this value (its standard deviation — particles
   * routinely land farther than ±spread). Absent keeps the plain
   * call (no spread).
   */
  spread?: number;
  /** Who sees it: a player or a list of players. Absent, everyone near the place. */
  to?: Expr;
  /** The flight of a "TRAIL" particle, which needs one; not allowed for another particle. */
  trail?: TrailStyle;
}

function requireMotion(value: number, what: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`${what} must be a finite number, 0 or more, got ${String(value)}`);
  }
  return value;
}

const DUST_COLOR_PATTERN: RegExp = /^#[0-9a-fA-F]{6}$/;

function requireDustColor(color: string, what = "dust color"): string {
  if (typeof color !== "string" || !DUST_COLOR_PATTERN.test(color)) {
    throw new RangeError(`${what} must be a "#RRGGBB" hex string, got ${String(color)}`);
  }
  return color;
}

function requireDustSize(size: number): number {
  if (typeof size !== "number" || !Number.isFinite(size) || size < 0) {
    throw new RangeError(`dust size must be a finite number, 0 or more, got ${String(size)}`);
  }
  return size;
}

/**
 * Construct a spawn-particle statement (engine builtin): spawn
 * `count` particles of the named Bukkit Particle at a location.
 * The name is a Particle enum name in uppercase snake case
 * ("FLAME", "HEART"); a well-shaped name the server does not
 * know is a warned no-op in the engine, never an error. The
 * count defaults to 1; a count of 0 or less spawns nothing.
 * `options.dust` gives a "DUST" spawn its colour and size
 * (Particle.DustOptions); it is ignored for any other particle.
 * `options.speed` / `options.spread` set the spawn's initial
 * speed and random spread; absent, the plain call keeps Bukkit's
 * defaults (speed 1, no spread) exactly as before.
 */
export function spawnParticle(
  particle: string,
  location: LocationExprInput,
  count?: number,
  options: SpawnParticleOptions = {},
): Stmt {
  const name = requireParticleName(particle);
  if (count !== undefined && (typeof count !== "number" || !Number.isFinite(count))) {
    throw new RangeError(`particle count must be a finite number, got ${String(count)}`);
  }
  const { dust, trail } = options;
  if ((name === "TRAIL") !== (trail !== undefined)) {
    throw new RangeError(
      name === "TRAIL"
        ? "a TRAIL particle needs the trail option: { target, color, ticks }"
        : `the trail option is for the TRAIL particle, not ${name}`,
    );
  }
  if (trail !== undefined && (!Number.isInteger(trail.ticks) || trail.ticks < 1)) {
    throw new RangeError(
      `trail ticks must be a whole number, 1 or more, got ${String(trail.ticks)}`,
    );
  }
  return withLoc({
    kind: "spawnParticle",
    particle: name,
    location,
    ...(count !== undefined ? { count } : {}),
    ...(dust !== undefined
      ? {
          dustColor: requireDustColor(dust.color),
          ...(dust.size !== undefined ? { dustSize: requireDustSize(dust.size) } : {}),
        }
      : {}),
    ...(trail !== undefined
      ? {
          trail: {
            target: trail.target,
            color: requireDustColor(trail.color, "trail color"),
            ticks: trail.ticks,
          },
        }
      : {}),
    ...(options.to !== undefined ? { to: options.to } : {}),
    // Speed and spread travel together: giving only one still
    // fills the other's plain-call default — speed 1 for ordinary
    // particles, 0 for "DUST" (whose engine-supplied dust spawn
    // has always flown at 0), spread 0 — so a spread-only spawn
    // does not silently change speed.
    ...(options.speed !== undefined || options.spread !== undefined
      ? {
          particleSpeed: requireMotion(
            options.speed ?? (name === "DUST" ? 0 : 1),
            "particle speed",
          ),
          particleSpread: requireMotion(options.spread ?? 0, "particle spread"),
        }
      : {}),
  });
}

/** The options of spawnParticles beyond name, centre and points. */
export interface SpawnParticlesOptions {
  /** Particles spawned at each point (default 1). */
  count?: number;
  /**
   * Dust look: one style for every point, or one style per point
   * (aligned with `points`). Applied only to "DUST" spawns; for
   * "DUST" the engine supplies white size-1 dust where a point
   * has no entry.
   */
  dust?: DustStyle | readonly DustStyle[];
  /** Initial speed (Bukkit's `extra`); speed/spread travel together as in spawnParticle. */
  speed?: number;
  /** Random spread around each point, per axis (a Gaussian standard deviation). */
  spread?: number;
  /** Who sees them: a player or a list of players. Absent, everyone near the place. */
  to?: Expr;
}

/**
 * Construct a spawn-particles statement (engine builtin): spawn
 * the particle at the centre plus each point offset, in one
 * statement. The centre expression is evaluated once by the
 * engine, so every point of the frame shares it (a shape cannot
 * tear mid-frame if the centre is the player and they move).
 * This is the statement particleShape/animateParticles emit
 * per frame.
 */
export function spawnParticles(
  particle: string,
  center: LocationExprInput,
  points: readonly (readonly [number, number, number])[],
  options: SpawnParticlesOptions = {},
): Stmt {
  const stmt = spawnParticlesNode(particle, center, points, options);
  // Direct use warns too (per-tick particles and baked points);
  // the shape builders warn once per effect instead, through
  // frameStatement, which builds the node without warning.
  warnBudgets(
    points.length * (options.count ?? 1),
    points.length,
    `spawnParticles("${particle}", …)`,
  );
  return stmt;
}

/** The spawnParticles node builder, without budget warnings (the shape builders warn per effect). */
function spawnParticlesNode(
  particle: string,
  center: LocationExprInput,
  points: readonly (readonly [number, number, number])[],
  options: SpawnParticlesOptions = {},
): Stmt {
  const name = requireParticleName(particle);
  if (name === "TRAIL") {
    throw new RangeError(
      '"TRAIL" needs its own target per particle, so spawnParticles/particleShape/' +
        "animateParticles cannot spawn it — use spawnParticle with the trail option",
    );
  }
  if (!Array.isArray(points) || points.length === 0) {
    throw new RangeError("spawnParticles needs at least one point");
  }
  const baked = points.map((p, i) => {
    if (!Array.isArray(p) || p.length !== 3 || !p.every((v) => Number.isFinite(v))) {
      throw new RangeError(
        `spawnParticles point ${String(i)} must be [x, y, z] with finite numbers`,
      );
    }
    return [p[0], p[1], p[2]] as const;
  });
  const count = options.count;
  if (count !== undefined && (!Number.isInteger(count) || count < 0)) {
    throw new RangeError(
      `particles per point must be a whole number, 0 or more, got ${String(count)}`,
    );
  }
  const dustOption = options.dust;
  const dust = (
    dustOption === undefined
      ? undefined
      : Array.isArray(dustOption)
        ? dustOption
        : baked.map(() => dustOption)
  ) as readonly DustStyle[] | undefined;
  if (dust !== undefined && dust.length !== baked.length) {
    throw new RangeError(
      `spawnParticles dust has ${String(dust.length)} entries for ${String(baked.length)} points`,
    );
  }
  const checkedDust =
    dust === undefined
      ? undefined
      : dust.map((d) => ({
          color: requireDustColor(d.color),
          ...(d.size !== undefined ? { size: requireDustSize(d.size) } : {}),
        }));
  return withLoc({
    kind: "spawnParticles",
    particle: name,
    location: center,
    points: baked,
    ...(count !== undefined ? { count } : {}),
    ...(checkedDust !== undefined ? { dust: checkedDust } : {}),
    ...(options.to !== undefined ? { to: options.to } : {}),
    ...(options.speed !== undefined || options.spread !== undefined
      ? {
          particleSpeed: requireMotion(
            options.speed ?? (name === "DUST" ? 0 : 1),
            "particle speed",
          ),
          particleSpread: requireMotion(options.spread ?? 0, "particle spread"),
        }
      : {}),
  });
}

/** The options of launchFirework: builder-level literals for the firework's single effect and its flight power. */
export interface FireworkOptions {
  /** Flight power (default 1); the engine clamps it to >= 0. */
  power?: number;
  /** Effect colors as "#RRGGBB" hex strings; an empty/absent list yields a default white effect. */
  colors?: readonly string[];
  /** Effect shape (default "BALL"). */
  type?: FireworkType;
  /** Whether the effect flickers (default false). */
  flicker?: boolean;
  /** Whether the effect leaves a trail (default false). */
  trail?: boolean;
}

const FIREWORK_TYPES: ReadonlySet<string> = new Set([
  "BALL",
  "BALL_LARGE",
  "BURST",
  "CREEPER",
  "STAR",
]);

const FIREWORK_COLOR_PATTERN: RegExp = /^#[0-9a-fA-F]{6}$/;

/**
 * Construct a launch-firework statement (engine builtin): spawn
 * a firework at a location with one effect built from the
 * options (colors as "#RRGGBB" hex strings, type, flicker,
 * trail) and the given flight power. Bad option shapes — an
 * unparseable hex color, an unknown type, a non-finite power —
 * are RangeErrors at build time.
 */
export function launchFirework(location: LocationExprInput, options: FireworkOptions = {}): Stmt {
  const { power, colors, type, flicker, trail } = options;
  if (power !== undefined && (typeof power !== "number" || !Number.isFinite(power))) {
    throw new RangeError(`firework power must be a finite number, got ${String(power)}`);
  }
  if (colors !== undefined) {
    if (!Array.isArray(colors)) {
      throw new RangeError('firework colors must be an array of "#RRGGBB" hex strings');
    }
    for (const color of colors) {
      if (typeof color !== "string" || !FIREWORK_COLOR_PATTERN.test(color)) {
        throw new RangeError(`firework color must be a "#RRGGBB" hex string, got ${String(color)}`);
      }
    }
  }
  if (type !== undefined && !FIREWORK_TYPES.has(type)) {
    throw new RangeError(`invalid firework type: ${String(type)}`);
  }
  if (flicker !== undefined && typeof flicker !== "boolean") {
    throw new RangeError("firework flicker must be a boolean");
  }
  if (trail !== undefined && typeof trail !== "boolean") {
    throw new RangeError("firework trail must be a boolean");
  }
  return withLoc({
    kind: "launchFirework",
    location,
    ...(power !== undefined ? { power } : {}),
    ...(colors !== undefined ? { colors: [...colors] } : {}),
    ...(type !== undefined ? { type } : {}),
    ...(flicker !== undefined ? { flicker } : {}),
    ...(trail !== undefined ? { trail } : {}),
  });
}

// ---------------------------------------------------------------------------
// Shapes and animation: curves sampled at build time into
// spawnParticles statements — one statement per FRAME, carrying
// the centre expression, every point offset of that frame and
// the shared spawn settings (the audio API's layering: an
// instrument builds playSound statements, a song expands to waits
// and playSound statements — here a shape builds one
// spawnParticles statement, an animation builds one per frame
// spaced by waits).
//
// The curve is evaluated here, while building, and only the fixed
// offsets from the centre are baked into the statement, so the
// centre itself stays a runtime expression: the effect follows
// the player for free, and no curve math runs on the server. The
// engine evaluates the centre once per frame statement (a shape
// cannot tear mid-frame if the player moves), then makes one
// world.spawnParticle call per point — the same packets, in the
// same order, the old one-statement-per-particle form sent.
//
// Budget: two separate limits, because they measure different
// costs. Per tick: particles spawned within one tick (points ×
// count of the fullest frame) — measured on the sandbox, 5000
// spawn calls in one tick took ~20–35 ms of server time (1000
// took ~15 ms; baseline chat round-trip is a few ms), and clients
// render every particle, so past 1000 in one tick the build
// warns. Total points: each point is a baked [x, y, z] triple in
// the emitted file (measured ~19 bytes of IR per point for a
// sampled circle), loaded and parsed
// on every reload, so past 10000 points the build warns by file
// size. Both are warnings, not errors — raise the effect knowingly.
// ---------------------------------------------------------------------------

/** Above this many particles spawned within one tick, particleShape/animateParticles warn at build time. */
const MAX_PARTICLES_PER_TICK = 1000;

/** Above this many baked points in one effect, particleShape/animateParticles warn at build time (file size/load). */
const MAX_TOTAL_POINTS = 10000;

/** The options shared by particleShape and animateParticles. */
export interface ParticleStyleOptions {
  /** Who sees it: a player or a list of players. Absent, everyone near the place. */
  to?: Expr;
  /** Points sampled along the curve (default 32); ignored when the shape is a ready point list. */
  points?: number;
  /** Particles spawned at each point (default 1). */
  count?: number;
  /**
   * The curve closes on itself: sample without duplicating the
   * first point at the end. Defaults to the curve's own `closed`
   * (a circleCurve, or a three.js curve built closed), else false.
   */
  closed?: boolean;
  /**
   * Initial speed of each particle (Bukkit's `extra`): 0 keeps the
   * particle at its point — the default here, so a shape holds
   * together instead of scattering at Bukkit's default speed of 1.
   * A positive value sends particles off in random directions at
   * about that speed (a burst at each point).
   */
  speed?: number;
  /**
   * Random spread around each point, per axis (Bukkit's offset):
   * the client multiplies it by a Gaussian random, so it is the
   * standard deviation of the scatter, not a bound. 0 by default,
   * so points land exactly on the curve.
   */
  spread?: number;
  /**
   * Dust color ("DUST" only): a "#RRGGBB" hex string, or a function
   * of (along, progress) — the point's position along the curve
   * (0 to 1) and, in an animation, the frame's progress (0 to 1;
   * 0 for a static shape). Evaluated at build time, so a gradient
   * along the curve that also moves over time is two arguments,
   * not a choice between them.
   */
  color?: string | ((along: number, progress: number) => string);
  /**
   * Dust size ("DUST" only): a number, or a function as for color.
   * Without a color the dust defaults to white.
   */
  size?: number | ((along: number, progress: number) => number);
}

/** What a shape can be: a curve, a `(t) => point` function, or a ready list of points (fibonacciSphere). */
export type ParticleShapeInput = CurveInput | readonly Vec3Like[];

/** Whether a shape declares itself closed (a circleCurve, a closed three.js curve, ...). */
function shapeClosed(shape: ParticleShapeInput): boolean {
  return (
    typeof shape === "object" &&
    shape !== null &&
    !Array.isArray(shape) &&
    typeof (shape as { closed?: unknown }).closed === "boolean" &&
    (shape as { closed?: boolean }).closed === true
  );
}

/**
 * Resolve a shape to its points and each point's position along
 * the curve (0 to 1) — the `along` a color/size function sees.
 * Closure resolves as options.closed ?? the curve's own `closed`
 * ?? false (sampleCurve applies the same rule).
 */
function resolveShape(
  shape: ParticleShapeInput,
  options: ParticleStyleOptions,
): { points: Vec3Like[]; alongs: number[] } {
  const closed = options.closed ?? shapeClosed(shape);
  if (Array.isArray(shape)) {
    if (shape.length === 0) throw new RangeError("a particle shape needs at least one point");
    const points = shape.map((p, i) => {
      if (
        p === null ||
        typeof p !== "object" ||
        !Number.isFinite(p.x) ||
        !Number.isFinite(p.y) ||
        !Number.isFinite(p.z)
      ) {
        throw new RangeError(
          `particle shape point ${String(i)} must be {x, y, z} with finite numbers`,
        );
      }
      return { x: p.x, y: p.y, z: p.z };
    });
    return {
      points,
      alongs: points.map((_, i) =>
        points.length <= 1 ? 0 : closed ? i / points.length : i / (points.length - 1),
      ),
    };
  }
  const points = sampleCurve(shape as CurveInput, options.points ?? 32, { closed });
  return {
    points,
    alongs: points.map((_, i) =>
      points.length <= 1 ? 0 : closed ? i / points.length : i / (points.length - 1),
    ),
  };
}

function dustAt(
  particle: string,
  options: ParticleStyleOptions,
  along: number,
  progress: number,
): DustStyle | undefined {
  const color =
    typeof options.color === "function" ? options.color(along, progress) : options.color;
  const size = typeof options.size === "function" ? options.size(along, progress) : options.size;
  if (color === undefined && size === undefined) return undefined;
  // Non-DUST particles ignore the dust; the builders warn about
  // that once (warnDustIgnored), not once per point.
  if (particle !== "DUST") return undefined;
  return {
    color: requireDustColor(color ?? "#FFFFFF"),
    ...(size !== undefined ? { size: requireDustSize(size) } : {}),
  };
}

function warnDustIgnored(particle: string, options: ParticleStyleOptions): void {
  if (particle !== "DUST" && (options.color !== undefined || options.size !== undefined)) {
    console.warn(
      `skript-ts: particle "${particle}" ignores color/size (only "DUST" takes dust options)`,
    );
  }
}

function requireCount(count: number | undefined): number {
  const n = count ?? 1;
  if (!Number.isInteger(n) || n < 0) {
    throw new RangeError(
      `particles per point must be a whole number, 0 or more, got ${String(count)}`,
    );
  }
  return n;
}

function warnBudgets(perTick: number, totalPoints: number, what: string): void {
  if (perTick > MAX_PARTICLES_PER_TICK) {
    console.warn(
      `skript-ts: ${what} spawns ${String(perTick)} particles in one tick — ` +
        `past the usual budget of ${String(MAX_PARTICLES_PER_TICK)} per tick; ` +
        `spread the effect over more ticks (frames/intervalTicks) or reduce points/count`,
    );
  }
  if (totalPoints > MAX_TOTAL_POINTS) {
    console.warn(
      `skript-ts: ${what} bakes ${String(totalPoints)} points into the emitted file — ` +
        `past the usual budget of ${String(MAX_TOTAL_POINTS)} points; ` +
        `reduce points/frames if loading slows down`,
    );
  }
}

/**
 * One frame as one statement: the transformed points, their
 * aligned dust styles (when any point has one), and the shared
 * count/speed/spread. Speed defaults to 0 here (Bukkit's plain
 * default is 1, which scatters a shape at once — probed by
 * packet on the sandbox).
 */
function frameStatement(
  particle: string,
  center: LocationExprInput,
  points: readonly Vec3Like[],
  count: number,
  dusts: readonly (DustStyle | undefined)[],
  options: ParticleStyleOptions,
): Stmt {
  const hasDust = dusts.some((d) => d !== undefined);
  return spawnParticlesNode(
    particle,
    center,
    points.map((p) => [p.x, p.y, p.z] as const),
    {
      count,
      ...(hasDust ? { dust: dusts.map((d) => d ?? { color: "#FFFFFF" }) } : {}),
      speed: options.speed !== undefined ? requireMotion(options.speed, "particle speed") : 0,
      spread: options.spread !== undefined ? requireMotion(options.spread, "particle spread") : 0,
      ...(options.to !== undefined ? { to: options.to } : {}),
    },
  );
}

/**
 * One static burst of a shape: sample the curve (or take the
 * point list) now, at build time, and spawn the particle at the
 * centre plus each sampled offset. Returns one statement for
 * the whole burst — splice the result into a command or event body:
 *
 * ```ts
 * command("ring", null, [
 *   ...particleShape("FLAME", locationOf(player()), circleCurve(2), { points: 24, closed: true }),
 * ])
 * ```
 */
export function particleShape(
  particle: string,
  center: LocationExprInput,
  shape: ParticleShapeInput,
  options: ParticleStyleOptions = {},
): Stmt[] {
  requireParticleName(particle);
  warnDustIgnored(particle, options);
  const count = requireCount(options.count);
  const { points, alongs } = resolveShape(shape, options);
  warnBudgets(points.length * count, points.length, `particleShape("${particle}", …)`);
  return [
    frameStatement(
      particle,
      center,
      points,
      count,
      points.map((_, i) => dustAt(particle, options, alongs[i] as number, 0)),
      options,
    ),
  ];
}

/** The options of animateParticles, on top of the shared style options. */
export interface ParticleAnimationOptions extends ParticleStyleOptions {
  /** How many frames the animation runs (a positive integer). One frame is a static shape. */
  frames: number;
  /** Game ticks between frames (default 1). The statements after the animation run when it ends. */
  intervalTicks?: number;
  /**
   * Radians turned around the centre's Y axis per frame (default
   * 0): a positive value spins the shape counter-clockwise seen
   * from above.
   */
  rotate?: number;
  /**
   * Scale of the offsets from the centre: a number, or a function
   * of the frame's progress (0 to 1) — `t => 0.5 + t` grows the
   * shape from half size to one-and-a-half. Default 1.
   */
  scale?: number | ((t: number) => number);
  /**
   * Draw the shape on progressively (default false): frame f shows
   * the first (f+1)/frames of the points, so the curve appears to
   * be drawn. Combined with rotate/scale it sweeps as it turns.
   */
  reveal?: boolean;
}

function evaluateScale(scale: ParticleAnimationOptions["scale"], t: number): number {
  const s = typeof scale === "function" ? scale(t) : (scale ?? 1);
  if (typeof s !== "number" || !Number.isFinite(s)) {
    throw new RangeError(`particle scale must be a finite number, got ${String(s)}`);
  }
  return s;
}

/**
 * An animated shape: `frames` frames of the shape, precomputed at
 * build time and spaced by `wait`s, optionally rotating, growing
 * and drawing itself on. Everything after the returned statements
 * in the trigger runs once the last frame has spawned.
 *
 * ```ts
 * command("aura", null, [
 *   ...animateParticles("DUST", locationOf(player()), spiralCurve(1.5, 3, 2), {
 *     points: 40, frames: 20, intervalTicks: 2, rotate: Math.PI / 8,
 *     scale: (t) => 0.6 + 0.8 * t,
 *     color: (_along, t) => (t < 0.5 ? "#FF8800" : "#FF0088"),
 *   }),
 * ])
 * ```
 */
export function animateParticles(
  particle: string,
  center: LocationExprInput,
  shape: ParticleShapeInput,
  options: ParticleAnimationOptions,
): Stmt[] {
  requireParticleName(particle);
  warnDustIgnored(particle, options);
  const count = requireCount(options.count);
  const { frames } = options;
  if (!Number.isInteger(frames) || frames < 1) {
    throw new RangeError(`animation frames must be a positive integer, got ${String(frames)}`);
  }
  const interval = options.intervalTicks ?? 1;
  if (!Number.isInteger(interval) || interval < 1) {
    throw new RangeError(
      `animation intervalTicks must be a positive integer, got ${String(options.intervalTicks)}`,
    );
  }
  const rotate = options.rotate ?? 0;
  if (!Number.isFinite(rotate)) {
    throw new RangeError(`animation rotate must be a finite number, got ${String(options.rotate)}`);
  }
  const { points: pts, alongs } = resolveShape(shape, options);
  // With reveal the early frames spawn only a prefix of the
  // points, so the baked-point total is the sum of what each
  // frame shows, not points × frames. The per-tick figure is
  // the fullest frame (the last one, with reveal).
  const totalPoints = options.reveal
    ? Array.from({ length: frames }, (_, f) =>
        Math.max(1, Math.round((pts.length * (f + 1)) / frames)),
      ).reduce((sum, shown) => sum + shown, 0)
    : pts.length * frames;
  warnBudgets(pts.length * count, totalPoints, `animateParticles("${particle}", …)`);
  const round4 = (v: number): number => {
    const n = Math.round(v * 1e4) / 1e4;
    return n === 0 ? 0 : n; // keep -0 out of the emitted offsets
  };
  const stmts: Stmt[] = [];
  for (let f = 0; f < frames; f++) {
    const t = frames === 1 ? 0 : f / (frames - 1);
    const scale = evaluateScale(options.scale, t);
    const angle = rotate * f;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const shown = options.reveal
      ? Math.max(1, Math.round((pts.length * (f + 1)) / frames))
      : pts.length;
    const framePoints: Vec3Like[] = [];
    const frameDusts: (DustStyle | undefined)[] = [];
    for (let i = 0; i < shown; i++) {
      const p = pts[i] as Vec3Like;
      const x = (p.x * cos + p.z * sin) * scale;
      const z = (-p.x * sin + p.z * cos) * scale;
      framePoints.push({ x: round4(x), y: round4(p.y * scale), z: round4(z) });
      frameDusts.push(dustAt(particle, options, alongs[i] as number, t));
    }
    stmts.push(frameStatement(particle, center, framePoints, count, frameDusts, options));
    if (f + 1 < frames) stmts.push(wait(interval, "ticks"));
  }
  return stmts;
}
