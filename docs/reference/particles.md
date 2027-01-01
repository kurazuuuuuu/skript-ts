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

| TS builder                                         | Effect                                                                           |
| -------------------------------------------------- | -------------------------------------------------------------------------------- |
| `spawnParticle(particle, location, count?, opts?)` | `world.spawnParticle(...)` at the location (default count 1)                     |
| `spawnParticles(particle, center, points, opts?)`  | one spawn call per point (`points` = `[x, y, z]` offsets), centre evaluated once |
| `launchFirework(location, options?)`               | spawn a Firework at the location and apply one effect built from the options     |
| `particleShape(particle, center, shape, options?)` | one `spawnParticles` statement carrying every sampled point (see below)          |
| `animateParticles(particle, center, shape, opts)`  | frames of a shape, spaced by waits, rotating/growing/drawing on                  |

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
- **Speed and spread**: `spawnParticle(..., { speed?, spread? })`
  sets Bukkit's `extra` (initial speed) and per-axis spawn offset.
  The spread is a standard deviation, not a bound: the client
  displaces each particle by a Gaussian random times it, so
  particles routinely land farther than `spread` from the place.
  Absent, the plain call keeps Bukkit's defaults (speed 1 —
  particles fly off in random directions — probed by packet on
  the sandbox: the plain call sends `velocityOffset` 1). The
  shape builders below default both to 0 instead, so a shape
  stays where it was put; that default belongs to the shapes,
  not to this statement.
- **Only for some players**: `to` shows the particles to a
  player, or to a list of players, and to nobody else — a
  personal signpost, for example. `spawnParticles`,
  `particleShape` and `animateParticles` take it, too. They
  still have to be near enough (512 blocks) and in the same
  world. Without a value, nobody sees anything. The
  512-block range belongs to this `to` form, which is sent
  with force: a client shows those particles past its own
  distance and particle settings, too. Without `to`,
  everyone near the place sees the particles only in
  Bukkit's ordinary range (about 32 blocks).
- **Trails**: a `"TRAIL"` particle glides in a straight line to
  `trail.target` and is gone after `trail.ticks`. It glows, so
  its `color` is as bright at night as by day. With the target
  at the same place it stays there for that time. A target with
  no world — a location whose world has no value — shows
  nothing. `trail` is
  required for `"TRAIL"` and a `RangeError` for any other
  particle; `spawnParticles` (and the shape builders built
  on it) reject `"TRAIL"` with a `RangeError`, because each
  point would need a target of its own.

  ```ts
  spawnParticle("TRAIL", from, 1, {
    to: player(),
    speed: 0,
    trail: { target: to, color: "#FFD060", ticks: 20 },
  });
  ```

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
`spawnParticles` statements — one per frame, carrying the
centre expression and every point offset of that frame.
`spawnParticles(particle, center, points, options?)` is also a
public builder for hand-baked points: `points` is a non-empty
list of `[x, y, z]` offsets, `options` takes `count` (per
point), `dust` (one style for all points, or one per point —
length must match), `speed` and `spread` with the same
defaults as `spawnParticle`.
Everything is computed **at build time** (like the song
scheduling in [Sound and music](audio.md)): the curve is
sampled in Node, and each frame's points are baked in as
fixed offsets. The centre stays a runtime expression — a
player, a location variable — evaluated once per frame by the
engine (a shape cannot tear mid-frame if the player moves),
so the shape follows it, while no curve math runs on the server.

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
  a target (answers nothing finite, or throws without one) is
  retried with a minimal one. A curve may carry `closed`
  (a `circleCurve` always does; a three.js `CatmullRomCurve3`
  built with `closed=true` does too); sampling and both
  builders default to it, and an explicit `closed` option
  overrides it either way.
- a **function** `(t) => ({ x, y, z })` of your own, `t` from
  0 to 1 along the curve;
- a **ready point list** (`fibonacciSphere(...)`), taken
  as-is.

Presets, each a `CurveLike` around the origin:
`circleCurve(radius, { y? })` (horizontal),
`spiralCurve(radius, height, turns)`,
`lineCurve(from, to)`, `bezierCurve(...controlPoints)`
(de Casteljau; 2 points are a line, 4 the cubic),
`catmullRomCurve(points, { closed? })` (passes through every
point; closed wraps back to the first), and
`fibonacciSphere(radius, points)` returning a point list over
a sphere's surface. `sampleCurve(curve, points, { closed? })`
is exported for anyone who wants the points themselves.
Bad shapes fail the build with a `RangeError` (a negative
radius, a non-finite coordinate, a curve returning no finite
point, …).

`particleShape(particle, center, shape, options?)` returns
one statement for the whole shape, to splice into a body:

```ts
command("ring", null, [
  ...particleShape("FLAME", locationOf(player()), circleCurve(2), {
    points: 24,
    closed: true, // a circle: do not duplicate the first point at the end
  }),
]);
```

Options (all evaluated at build time):

| Option                                          | Meaning                                                                                                                                                                                            |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `to?: Expr`                                     | who sees the shape: a player or a list of players (absent: everyone near, in Bukkit's ordinary range of about 32 blocks; with `to`, the 512-block same-world range above applies, sent with force) |
| `points?: number`                               | samples along the curve (default 32; ignored for a point list)                                                                                                                                     |
| `count?: number`                                | particles spawned at each point (default 1)                                                                                                                                                        |
| `closed?: boolean`                              | the curve closes on itself: sample at `i/points`, not `i/(points-1)`. Defaults to the curve's own `closed` (a `circleCurve`, a three.js curve built closed)                                        |
| `speed?: number`                                | initial speed per particle (default 0: the shape holds together; Bukkit's plain-call default is 1)                                                                                                 |
| `spread?: number`                               | random spread around each point, per axis (default 0). A Gaussian standard deviation, not a ±bound                                                                                                 |
| `color?: string \| (along, progress) => string` | dust colour (`"DUST"` only): `along` = position along the curve (0–1), `progress` = animation progress (0 for a static shape)                                                                      |
| `size?: number \| (along, progress) => number`  | dust size (`"DUST"` only), same arguments; without a colour the dust is white                                                                                                                      |

`color`/`size` on a particle other than `"DUST"` warn once at
build time and are dropped. Direct `spawnParticles` calls warn
under the same two budgets (its own points are one tick's worth);
the shape builders warn once per effect instead of per frame, so
an effect never warns twice for the same points. A shape is one `spawnParticles`
statement per frame: the centre expression is evaluated once
per frame by the engine (a shape cannot tear mid-frame if the
player moves), then one spawn call per point — the same
packets, in the same order, as one statement per particle
sent (verified by packet comparison on the sandbox). Two
build-time budgets warn (never fail) past their limits, because
they measure different costs: particles spawned **within one
tick** (`points × count`, the fullest frame with an animation)
past 1000 — on the sandbox, 5000 spawn calls in one tick took
~20–35 ms of server time (1000 took ~15 ms), and every nearby
client renders each particle; and **total baked points** past
10000 — each point is an `[x, y, z]` triple in the emitted file
(measured ~19 bytes of IR per point for a sampled circle; a
4840-point shape measured 0.09 MB), so the total
is a file-size/load budget, not a tick one. An ordinary
40-point, 50-frame animation (40 per tick, 2000 points) warns
on neither.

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

`color`/`size` functions receive `(along, progress)` in both
builders — the point's place on the curve and the frame's
progress — so a gradient along the curve can also move over
time, instead of trading one axis for the other. Animations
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
    color: (_along, t) => (t < 0.5 ? "#FF8800" : "#FF0088"),
    size: 1.5,
  }),
]);
```

`examples/particles.ts` drives both from commands at the
player's location (`/ring`, `/wave`, `/spiral`), and
`examples/behavior/particles.behavior.ts` pins the contract
under the engine on the `world_particles` packets the bot
receives: `/ring`'s flame count, positions (radius ~2 from the
player) and speed 0; `/spiral`'s per-frame bursts, turning
radius and orange-to-pink dust; `/dustplain`'s single white
dust particle. Deleting the effect statements fails those
assertions (probed: `/ring` with its shape removed fails with
0 packets), so a silently empty effect cannot pass.
