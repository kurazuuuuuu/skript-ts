# Particles and fireworks (engine-only)

Part of the [supported subset](../reference.md).

Fire-and-forget visual effects, executed natively on
the Bukkit API. The real Skript 2.17.1 has **no**
native particle or firework effect (probed: `show 10
of flame at ...`, `draw ...` and `launch firework at
...` are all parse errors), so both statements are
**engine-only** builtins, like the addon slices: the
emitter throws on these kinds, scripts using them
deploy as IR only, and Skript-mode deployment skips
them. Neither statement has a result, and neither can
fail a script — every failure mode below is a warned
no-op or a skipped option in the engine.

| TS builder                                         | Effect                                                                       |
| -------------------------------------------------- | ---------------------------------------------------------------------------- |
| `spawnParticle(particle, location, count?, opts?)` | `world.spawnParticle(...)` at the location (default count 1)                 |
| `launchFirework(location, options?)`               | spawn a Firework at the location and apply one effect built from the options |
| `particleShape(particle, center, shape, options?)` | one `spawnParticle` per sampled point of a curve (see below)                 |
| `animateParticles(particle, center, shape, opts)`  | frames of a shape, spaced by waits, rotating/growing/drawing on              |

- **Particle name contract**: `particle` is a Bukkit
  `Particle` enum name as a plain string — `"FLAME"`,
  `"HEART"`, `"CRIT_PORTAL"`, and so on. The builder
  validates only the **shape**: uppercase snake case
  (`RangeError` otherwise). Enum membership is a
  server-version fact, so the engine resolves the name
  with `Particle.valueOf` inside a guard: an unknown
  (but well-shaped) name logs a warning and spawns
  nothing — it never crashes the script. A `count` of
  0 or less is likewise a no-op. The location is any
  location-valued expression (a location, a block, or
  an entity — the engine's usual at-position coercion).
- **Dust colour and size**: `spawnParticle("DUST", loc, count,
  { dust: { color: "#RRGGBB", size? } })` spawns with Bukkit
  `Particle.DustOptions` (colour validated at build time,
  `RangeError` on a bad hex string or a negative/non-finite
  size). Every `"DUST"` spawn carries dust options in the
  engine — Paper rejects a data-less DUST spawn (probed on
  the sandbox: `missing required data class
  Particle$DustOptions`) — so a missing colour defaults to
  white and a missing size to 1, with or without the `dust`
  option. The dust options are ignored for every other
  particle name.
- **Firework options** (all builder-level literals,
  validated at build time — `RangeError` on a bad
  shape):
  - `power?: number` — flight power, default 1; the
    engine clamps it to >= 0 (and to Bukkit's maximum
    of 255).
  - `colors?: readonly string[]` — the effect's colors
    as `"#RRGGBB"` hex strings. Engine side, an
    unparseable color is skipped; when no color
    remains (or none was given) the effect defaults to
    white.
  - `type?: "BALL" | "BALL_LARGE" | "BURST" |
    "CREEPER" | "STAR"` — the `FireworkEffect.Type`
    name, default `"BALL"`.
  - `flicker?: boolean`, `trail?: boolean` — the
    effect's flags, default false.

### Shapes from curves (build time)

`particleShape` and `animateParticles` turn a curve into
`spawnParticle` statements. Everything is computed **at build
time** (like the song scheduling in [Sound and
music](audio.md)): the curve is sampled in Node, and
each sampled point becomes one statement placing the particle
at the centre expression plus a fixed offset
(`offsetLocation(center, x, y, z)`). The centre stays a runtime
expression — a player, a location variable — so the shape
follows it, while no curve math runs on the server.

A shape is any of:

- a **curve**: anything with `getPoint(t)` returning a point
  with numeric `x`/`y`/`z` — the structural `CurveLike` type.
  The curve classes of the `three` package
  (`CatmullRomCurve3`, `CubicBezierCurve3`, …) satisfy it
  directly once your own project installs `three` as a
  devDependency (skript-ts does not depend on `three`; its
  curve classes compute in plain Node — see
  [libraries](../libraries.md)). Sampling calls `getPoint(t)`
  with no target first, because three.js curves fill a plain
  target object by calling methods on it; a curve that needs
  a target and answers nothing finite is retried with a
  minimal one.
- a **function** `(t) => ({ x, y, z })` of your own, `t` from
  0 to 1 along the curve;
- a **ready point list** (`fibonacciSphere(...)`), taken
  as-is.

Presets, each a `CurveLike` around the origin:
`circleCurve(radius, { y? })` (horizontal),
`spiralCurve(radius, height, turns)`,
`lineCurve(from, to)`, `bezierCurve(...controlPoints)`
(de Casteljau; 2 points are a line, 4 the cubic),
`catmullRomCurve(points)` (passes through every point), and
`fibonacciSphere(radius, points)` returning a point list over
a sphere's surface. `sampleCurve(curve, points, { closed? })`
is exported for anyone who wants the points themselves.
Bad shapes fail the build with a `RangeError` (a negative
radius, a non-finite coordinate, a curve returning no finite
point, …).

`particleShape(particle, center, shape, options?)` returns
one statement per point, to splice into a body:

```ts
command("ring", null, [
  ...particleShape("FLAME", locationOf(player()), circleCurve(2), {
    points: 24,
    closed: true, // a circle: do not duplicate the first point at the end
  }),
]);
```

Options (all evaluated at build time):

| Option                            | Meaning                                                              |
| --------------------------------- | -------------------------------------------------------------------- |
| `points?: number`                 | samples along the curve (default 32; ignored for a point list)       |
| `count?: number`                  | particles spawned at each point (default 1)                          |
| `closed?: boolean`                | the curve closes on itself: sample at `i/points`, not `i/(points-1)` |
| `color?: string \| (t) => string` | dust colour (`"DUST"` only), per point at `t` along the curve        |
| `size?: number \| (t) => number`  | dust size (`"DUST"` only); without a colour the dust is white        |

`color`/`size` on a particle other than `"DUST"` warn once at
build time and are dropped. Each point is one
`world.spawnParticle` call in the engine, so the particle
total is `points × count` (× `frames` below); past 1000 the
build warns and names the total — a warning, not an error.

### Animating a shape

`animateParticles(particle, center, shape, options)` returns
`frames` frames of the shape, precomputed at build time and
spaced by `wait`s — the same unfolding a song's playback
uses, so statements after the animation run when its last
frame has spawned. On top of the shape options:

| Option                            | Meaning                                                                                   |
| --------------------------------- | ----------------------------------------------------------------------------------------- |
| `frames: number`                  | how many frames (positive integer; 1 is a static shape, no wait)                          |
| `intervalTicks?: number`          | game ticks between frames (default 1)                                                     |
| `rotate?: number`                 | radians per frame about the centre's Y axis (positive turns counter-clockwise from above) |
| `scale?: number \| (t) => number` | offset scale per frame (`t` = frame progress 0–1); `t => 0.5 + t` grows the shape         |
| `reveal?: boolean`                | draw on progressively: frame _f_ shows the first (_f_+1)/`frames` of the points           |

`color`/`size` functions receive the frame's progress, so a
colour can travel through the effect as it grows. Animations
are finite by construction: there is no stop/loop token (a
song's playback machinery) — repeat the statements or call
the effect again from a periodical for a looping aura.

```ts
command("aura", null, [
  ...animateParticles("DUST", locationOf(player()), spiralCurve(1.5, 3, 2), {
    points: 40,
    frames: 20,
    intervalTicks: 2,
    rotate: Math.PI / 8,
    scale: (t) => 0.6 + 0.8 * t,
    color: (t) => (t < 0.5 ? "#FF8800" : "#FF0088"),
    size: 1.5,
  }),
]);
```

`examples/particles.ts` drives both from commands at the
player's location (`/ring`, `/wave`, `/spiral`), and
`examples/behavior/particles.behavior.ts` pins the execution
contract under the engine: the effects are visual, so the
test asserts that each statement runs without errors (proven
by the follow-up broadcast in the same trigger — for
`/spiral`, after its waits), not the visuals themselves.
