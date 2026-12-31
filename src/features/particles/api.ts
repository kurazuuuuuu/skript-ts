import type { LocationExprInput, Stmt } from "../../ast.js";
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

/** The optional settings of spawnParticle beyond name, place and count. */
export interface SpawnParticleOptions {
  /** Dust color/size, applied only when the particle is "DUST" (ignored otherwise). */
  dust?: DustStyle;
}

const DUST_COLOR_PATTERN: RegExp = /^#[0-9a-fA-F]{6}$/;

function requireDustColor(color: string): string {
  if (typeof color !== "string" || !DUST_COLOR_PATTERN.test(color)) {
    throw new RangeError(`dust color must be a "#RRGGBB" hex string, got ${String(color)}`);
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
  const dust = options.dust;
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
// spawnParticle statements (the audio API's layering: an
// instrument builds playSound statements, a song expands to waits
// and playSound statements — here a shape builds spawnParticle
// statements, an animation builds spawnParticle/wait statements).
//
// The curve is evaluated here, while building, and only the fixed
// offsets from the centre are baked into statements, so the
// centre itself stays a runtime expression: the effect follows
// the player (or wherever the centre expression points) for free,
// and no curve math runs on the server. Animation frames are
// likewise precomputed — each frame is its own statements, spaced
// by waits — with one spawnParticle per point per frame.
//
// Budget: the engine spawns one world.spawnParticle call per
// emitted statement, so points × count × frames is the particle
// count of the whole effect (and points × count per tick while it
// runs). Past MAX_PARTICLES a build-time warning names the total;
// it is a warning, not an error — raise the effect knowingly.
// ---------------------------------------------------------------------------

/** Above this many particles in one effect, particleShape/animateParticles warn at build time. */
const MAX_PARTICLES = 1000;

/** The options shared by particleShape and animateParticles. */
export interface ParticleStyleOptions {
  /** Points sampled along the curve (default 32); ignored when the shape is a ready point list. */
  points?: number;
  /** Particles spawned at each point (default 1). */
  count?: number;
  /** The curve closes on itself: sample without duplicating the first point at the end (a circle). */
  closed?: boolean;
  /**
   * Dust color ("DUST" only): a "#RRGGBB" hex string, or a function
   * of the position along the curve (0 to 1; in an animation, of
   * the frame's progress). Evaluated at build time.
   */
  color?: string | ((t: number) => string);
  /**
   * Dust size ("DUST" only): a number, or a function as for color.
   * Without a color the dust defaults to white.
   */
  size?: number | ((t: number) => number);
}

/** What a shape can be: a curve, a `(t) => point` function, or a ready list of points (fibonacciSphere). */
export type ParticleShapeInput = CurveInput | readonly Vec3Like[];

function resolvePoints(shape: ParticleShapeInput, options: ParticleStyleOptions): Vec3Like[] {
  if (Array.isArray(shape)) {
    if (shape.length === 0) throw new RangeError("a particle shape needs at least one point");
    return shape.map((p, i) => {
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
  }
  return sampleCurve(shape as CurveInput, options.points ?? 32, {
    closed: options.closed ?? false,
  });
}

function dustAt(particle: string, options: ParticleStyleOptions, t: number): DustStyle | undefined {
  const color = typeof options.color === "function" ? options.color(t) : options.color;
  const size = typeof options.size === "function" ? options.size(t) : options.size;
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
  if (!Number.isFinite(n) || n < 0) {
    throw new RangeError(
      `particles per point must be a finite number, 0 or more, got ${String(count)}`,
    );
  }
  return n;
}

function warnBudget(total: number, perFrame: number, what: string): void {
  if (total > MAX_PARTICLES) {
    console.warn(
      `skript-ts: ${what} spawns ${String(total)} particles in total (${String(perFrame)} per frame) — ` +
        `past the usual budget of ${String(MAX_PARTICLES)}; each point is one spawnParticle statement, ` +
        `so reduce points/count/frames if the effect lags`,
    );
  }
}

function spawnAt(
  particle: string,
  center: LocationExprInput,
  p: Vec3Like,
  count: number,
  dust: DustStyle | undefined,
): Stmt {
  return spawnParticle(
    particle,
    offsetLocation(center, p.x, p.y, p.z),
    count,
    dust !== undefined ? { dust } : {},
  );
}

/**
 * One static burst of a shape: sample the curve (or take the
 * point list) now, at build time, and spawn the particle at the
 * centre plus each sampled offset. Returns one statement per
 * point — splice the result into a command or event body:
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
  const pts = resolvePoints(shape, options);
  warnBudget(pts.length * count, pts.length * count, `particleShape("${particle}", …)`);
  return pts.map((p, i) => {
    // The t a color/size function sees is the point's position
    // along the sampled curve: i/points on a closed curve (the
    // same t sampleCurve sampled at), i/(points-1) otherwise.
    const t = pts.length <= 1 ? 0 : options.closed ? i / pts.length : i / (pts.length - 1);
    return spawnAt(particle, center, p, count, dustAt(particle, options, t));
  });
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
 *     color: (t) => (t < 0.5 ? "#FF8800" : "#FF0088"),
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
  const pts = resolvePoints(shape, options);
  // With reveal the early frames spawn only a prefix of the
  // points, so the total is the sum of what each frame shows,
  // not points × frames.
  const total = options.reveal
    ? Array.from({ length: frames }, (_, f) =>
        Math.max(1, Math.round((pts.length * (f + 1)) / frames)),
      ).reduce((sum, shown) => sum + shown * count, 0)
    : pts.length * count * frames;
  warnBudget(total, pts.length * count, `animateParticles("${particle}", …)`);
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
    const dust = dustAt(particle, options, t);
    for (let i = 0; i < shown; i++) {
      const p = pts[i] as Vec3Like;
      const x = (p.x * cos + p.z * sin) * scale;
      const z = (-p.x * sin + p.z * cos) * scale;
      stmts.push(
        spawnAt(
          particle,
          center,
          { x: round4(x), y: round4(p.y * scale), z: round4(z) },
          count,
          dust,
        ),
      );
    }
    if (f + 1 < frames) stmts.push(wait(interval, "ticks"));
  }
  return stmts;
}
