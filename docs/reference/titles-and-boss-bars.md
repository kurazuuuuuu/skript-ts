# Display effects and boss bars

Part of the [supported subset](../reference.md).

Titles, the action bar, and boss bars — core language,
identical under Skript and under the engine jar. Every
behavior below was probed against the real Skript 2.17.1
with the client's packets captured raw (see the
development log).

- **Titles**: `sendTitle(target, text, options?)` with
  `options.subtitle` and literal timing options `fadeIn` /
  `stay` / `fadeOut` (each `{ amount, unit }`, fractional
  amounts allowed). The emitted tail comes **after** the
  target — `... to player for 5 seconds with fadein 1
  second and fade out 1 second` (putting `for` before `to`
  is a parse error in the original). Wire behavior: with
  **no** timing given, no times packet is sent at all (the
  client keeps its previous timings); with **any** timing
  given, one times packet precedes the text packets and the
  unspecified parts are filled with the defaults **fade-in
  10 / stay 70 / fade-out 20 ticks**. Packets go out in the
  order times → subtitle → title. A title-only send sends
  no subtitle packet and vice versa. `sendSubtitle(target,
  text, timingOptions?)` is the subtitle-only form.
  `clearTitle(target)` hides the title; `resetTitle(target)`
  also resets the timings (one packet, carrying the reset
  flag). Title texts are any expression, stringified like a
  chat message.
- **Action bar**: `sendActionBar(target, message)` — one
  packet, no timing concept.
- **Boss bars** (core since Skript 2.16): the create
  expression `bossBar({ title?, color? })` makes a bar
  value — fresh bars have an empty title, progress 1, a
  white color and a solid style (all read off the add
  packet). `setBossBarTitle` / `setBossBarColor` (a literal
  name: pink, blue, red, green, yellow, purple, white) /
  `setBossBarProgress` write the properties — progress is
  a **fraction** 0..1 that the original clamps (writing 50
  reads back 1; percent literals in hand-written Skript are
  the same fraction divided by 100). `addBossBarViewer` /
  `removeBossBarViewer` manage the viewer set, and
  `bossBarTitleOf` / `bossBarProgressOf` read the
  properties back. **A bar cannot be saved**: storing one
  in a persistent variable is a load error in the original
  ("a boss bar cannot be saved"), so bars live in locals;
  the engine keeps the value in memory and drops it on
  variable save instead of erroring (recorded divergence).
  With a title that is missing or no text there is no bar at
  all. A bar in a text reads `boss bar titled 'Hello'`, or
  `boss bar with id 'minecraft:raid' titled 'Hello'` with a
  key; `nameOf(bar)` is its title, too.

- **Keyed boss bars, styles, flags, sections** (phase 24,
  probed on 2.17.1): `keyedBossBar(key, { title?, color? })`
  creates a bar in the server's persistent boss bar storage;
  evaluating the create **replaces** any bar stored under
  the key with a fresh one (empty title, progress **0** —
  the vanilla custom-bossbar default). `keyedBossBarOf(key)`
  fetches by key: a missing key yields no value and never
  creates a bar. Keys are full namespaced keys (a bare key
  lives in `minecraft:`; lowercase letters, digits, `.`
  `_` `-`, plus `/` in the key part) — an invalid key is a
  runtime error in the original and yields nothing here.
  `deleteKeyedBossBar(key)` removes a stored bar (a silent
  no-op when missing). Keyed bars **can** be saved: a
  persistent variable records the key and resolves it on
  load. They survive restarts — except progress, which the
  vanilla storage does not save and which reads back 0.
  `bossBarKeyOf(bar)` reads the full `namespace:key` text
  (not set for plain bars). `setBossBarStyle(bar, style)`
  writes a style literal (`solid`, `6 notches`, `10
  notches`, `12 notches`, `20 notches`);
  `bossBarStyleOf(bar)` reads it back as `solid` or
  `N segments` (the original's asymmetric spellings).
  `setBossBarFlag(bar, flag, enabled)` with flags
  `darkenSky` / `createFog` / `playBossMusic` emits the
  make / make-no-longer effects; the conditions
  `bossBarDarkensSky` / `bossBarCreatesFog` /
  `bossBarPlaysBossMusic` read them (fresh bars have all
  flags off). `createBossBarSection(target, body, { key?,
  color? })` is the section creation form: the body
  addresses the new bar as `eventBossBar()` (`event-bossbar`)
  and the target is bound after the body runs; the section
  head takes a color but no title clause (the docs'
  keyed+title section example does not parse in the
  original — set the title in the body). Recorded, not
  reproduced: deleting the keyed **create** expression
  crashes the original (ClassCastException), so deletion
  here emits the fetch form; and the enclosing event's
  `player` is not visible inside a section in the original
  either.

`examples/display.ts` exercises all of it — a timed title
with subtitle and an action bar on join, the `/dtplain`,
`/dtstay`, `/dtsub`, `/dtclear`, `/dtreset` and `/dbar`
commands, and the `/dbshow` / `/dbfresh` boss bar
lifecycles — and `examples/behavior/display.behavior.ts`
asserts on the client's actual title / action bar /
boss bar packets under both runtimes.

`examples/bossbar.ts` runs the keyed battery as the
`/bossbar` command, and
`examples/behavior/bossbar.behavior.ts` asserts the
narrated sequence (create / reset / style / flag / key /
sections / variable storage / delete) and the shown bar's
wire packet under both runtimes.

Deliberate deferrals (recorded): plural audiences as title
targets (the original's `%audiences%`; this subset's sends
target one player, as elsewhere).
