# Events

Part of the [supported subset](../reference.md).

| TypeScript        | Skript               |
| ----------------- | -------------------- |
| `onJoin`          | `on join:`           |
| `onFirstJoin`     | `on first join:`     |
| `onQuit`          | `on quit:`           |
| `onChat`          | `on chat:`           |
| `onDeath`         | `on death:`          |
| `onBlockBreak`    | `on block break:`    |
| `onBlockPlace`    | `on block place:`    |
| `onRightClick`    | `on right click:`    |
| `onLeftClick`     | `on left click:`     |
| `onDamage`        | `on damage:`         |
| `onPickup`        | `on pick up:`        |
| `onDrop`          | `on drop:`           |
| `onRespawn`       | `on respawn:`        |
| `onBedEnter`      | `on bed enter:`      |
| `onBedLeave`      | `on bed leave:`      |
| `onConsume`       | `on consume:`        |
| `onCraft`         | `on craft:`          |
| `onProjectileHit` | `on projectile hit:` |
| `onToggleSneak`   | `on toggle sneak:`   |
| `onToggleSprint`  | — (engine-only)      |
| `onSwapHand`      | — (engine-only)      |
| `onSmelt`         | `on smelt:`          |
| `onMove`          | `on player move:`    |
| `onAreaEnter`     | — (engine-only)      |
| `onAreaLeave`     | — (engine-only)      |

## Event contexts (typed callbacks, feedback T2)

Every event builder above also accepts a **callback body**,
`(ctx) => Stmt[]`, as an alternative to the statement array:
`onDamage((ctx) => [send(ctx.victim(), ...)])`. The callback is
evaluated once at build time and its statements go through the
exact same path as the array form — the AST, the emitted `.sk`
and the IR are identical (pinned pairwise for every builder by
`tests/eventctx.test.ts`, and by the `eventctx` golden sample).
The array form keeps working unchanged; the callback form is
purely additive and differs only at the type level:

- **ctx carries only the values that exist in that event.**
  Each ctx method returns the same expression node as the free
  function of the same name (`ctx.victim()` is `victim()`), but
  a value the event does not have is not on its ctx at all, so
  using it is a compile error: a damage or death ctx has no
  `player()` (Skript rejects `player` there at parse time), a
  left-click ctx has no `clickedEntity()`, a fishing ctx has no
  `eventItem()`, and so on.
- **Values that may be absent are Maybe-branded.** An accessor
  whose event value can be missing in a firing — `attacker()`
  in damage / death / projectile-hit (environmental damage, a
  dispenser shot), `eventBlock()` in clicks (an air click),
  `eventItem()` in clicks and inventory clicks (an empty hand /
  slot), `player()` in entity pickup and placeholder requests
  (a mob picker, an offline request), the payload readers of
  http / cf responses — returns a `Maybe…Expr` type
  (`MaybeEntityExpr`, `MaybeBlockExpr`, `MaybeItemExpr`,
  `MaybePlayerExpr`, or the unbranded `MaybeExpr`). Since the
  T1 full rollout the payload readers with a known kind use the
  matching new Maybe brands instead of the generic one —
  `httpStatus()` / `cfR2Size()` return `MaybeNumExpr`,
  `httpBody()` / `httpError()` / `cfError()` / `cfSignedUrl()`
  and `guiEventId()` return `MaybeTextExpr` (the full Maybe
  family also has `MaybeBoolExpr`, `MaybeWorldExpr`,
  `MaybeInventoryExpr`, `MaybeBossBarExpr`,
  `MaybeTimespanExpr` and `MaybeDateExpr`). A Maybe type
  carries ONLY the maybe brand — never a definite brand as
  well — so there are no double-branded intersection types,
  and a Maybe value fills neither a strict `defineFn` slot nor
  a lenient `…ExprInput` builder slot. A Maybe
  value is still an `Expr`, so generic positions (`fmt()` parts,
  comparisons, `send()` targets) and `isSet(...)` accept it
  directly, but it does **not** fill a definite branded slot —
  passing `ctx.attacker()` to a `defineFn` parameter declared
  `entity` is a compile error, because at runtime that argument
  would silently be unset. Branch on `isSet(...)` for the
  runtime check and assert presence with the existing
  `asEntity` / `asPlayer` / `asBlock` / `asItem` casts when a
  definite slot needs the value. (The free functions keep their
  definite return types; only ctx accessors are Maybe-branded.)
- **Generic expressions are unaffected.** A callback body is an
  ordinary statement list, so variables, function calls,
  arithmetic and everything else keep using the free builders;
  ctx is only for event-context values. Typing is therefore
  opt-in per handler: array-form handlers keep the pre-T2
  behaviour exactly.

The per-event ctx surface follows the event-value semantics
documented in the sections below (gameplay events, event
filters, generalized events), in [items / inventories](items.md)
and in the engine-builtin event sections: player-only events expose
`player()`; chat adds `chatMessage()`; damage exposes
`victim()` / `attacker()` (Maybe) / `damageAmount()` /
`damageCause()`; clicks expose `player()` plus Maybe
`eventBlock()` / `eventItem()` (and, right click only, Maybe
`clickedEntity()`); the fishing family exposes `player()` /
`fishingHook()` / `eventFishingState()` and the hook readings,
with `eventEntity()` added on the two catch events; inventory
click / drag expose `eventInventory()` and their slot / cursor
values; the builtin completion events expose their payload
readers (`wsId()` / `wsMessage()`, `timerId()`, the placeholder
parts, `http…()` / `cf…()` readers, `resourcePackStatus()`).
A periodical (`every`) callback receives an empty context,
matching its no-event-value semantics. `examples/eventctx.ts`
exercises the core events and carries the compile-time
negative checks as suppressed type errors.

## Gameplay events

The gameplay events are core language: the same script runs
under Skript (as emitted `.sk`) and under the engine jar (which
fires them from its own Bukkit listeners). This slice is the
_unfiltered_ forms; the filtered variants (`on break of
stone:`, `on damage of player by zombie:`) and the next batch
of events are the following section. The generic `on click:`
(the right/left pair covers it) and the block-damage event
(Skript's own docs point at the left-click event for that) are
not included.

Event values (verified against the real Skript 2.17.1 with probe
scripts and the behavior test):

- `eventBlock()` is the block the event is about; a click into
  air has no block. `locationOf(eventBlock())` gives its
  location.
- `eventItem()` is the item in hand for **click** events and the
  item being placed for **place** events. In **break** events it
  is the broken block _in item form_, **not** the tool in hand
  (pinned live: digging grass with a sword in hand reported
  `grass block`). An empty hand means the value is _absent_ —
  inside a string it reads `<none>`, not `air`. In a break the
  value exists only when the broken block's material is itself an
  item; probed live against Skript 2.17.1 (`%event-item%` beside
  `event-item is set`), it is _absent_ for a potted allium or fern,
  a wall torch (never the `torch` it would place), carrots at full
  growth (never `carrot` — wheat is the opposite: its block material
  is the item too, and reads `wheat`), fire, a cauldron holding
  water, lava or powder snow (never `cauldron`), redstone wire
  (never `redstone`), and a grown sweet berry bush (never
  `sweet berries`). The handlers still run for those breaks and can
  cancel them; only the value is absent.
- `toolOf(player())` is the item in the player's **main hand** —
  the tool the event-item of a break is not. It is not an event
  value: it reads the live hand in any context that has a player
  value, so a break handler can write the two apart (the
  behavior test pins it: digging grass with a diamond sword in
  hand reports block item `grass block` and tool
  `diamond sword`). `offHandToolOf(player())` is the same read
  for the **off hand**. An empty hand reads as the `air` item
  here — unlike the event-item above, whose empty hand has no
  value at all: the tool expressions follow Skript's
  player-tool expression, whose empty hand is air (probed on
  the real Skript: an empty hand has a value of type `air`).
  Every living entity has hands; any other target has no value.
  The string form is
  the plain `air`: the raw runtimes report the empty hand as
  an amount-0 stack (`0 airs`), and feedback G3 (2026-11-14,
  third batch) had that unified — the engine normalizes the
  hand read to an air item that reads as amount 1, so
  `fmt(toolOf(p))` reads `air`, never `0 airs`.
- In damage events, `victim()` is the entity taking damage and
  `attacker()` the entity that caused it; `attacker()` has no
  value for environmental damage (fall, lava, ...). The bare
  `player()` / `eventPlayer()` are **not defined** in damage
  events — Skript rejects them at parse time ("There's no
  player in an on damage event"), and the engine mirrors that by
  leaving both unset there.
- A **projectile damager resolves to its shooter**:
  `attacker()` is the entity that shot the projectile, never
  the projectile itself (pinned live: a snow golem's snowballs
  and a skeleton's arrows both read the shooter as the
  attacker, the damage header's `by` filter matches the
  shooter, and a death by projectile credits the shooter).
  The engine mirrors this for entity shooters; a projectile
  from a non-entity source (a dispenser) keeps the projectile
  itself as the attacker.
- `damageAmount()` and `setDamage()` are in **hearts**, like
  `healthOf()`: `/damage <player> 5` reads `2.5`, and
  `setDamage(3)` takes six health points (probed). It is the
  amount before armor, effects and absorption; the amount after
  them is [`finalDamage()`](vitals.md#the-damage-that-counts)
  (engine-only).
- `damageAmount()` is the event's _current_ amount: it reflects
  `setDamage()` writes made earlier in the same handler. The
  amount itself is the server's computation (a fist hit is `0.5`
  only at full attack charge), identical under both runtimes
  because the engine reads the same Bukkit event.
- `damageCause()` is the cause as a text. Most causes read as
  their lowercase name (`fall`, `lava`), but Skript's names are
  not a mechanical transform: an entity attack prints as
  `attack` (pinned live), and `FIRE_TICK` reads `burning`. A
  mob's **arrow** hit also reads `attack`, while a snow
  golem's **snowball** hit reads `projectile` (both pinned
  live).
- `cancelEvent()` flags the underlying event cancelled — the
  block stays, the damage is not applied — and
  `uncancelEvent()` undoes a cancellation made earlier in the
  same event. Outside a cancellable event they do nothing.
- An entity used as text reads as its name for players and as
  its type name (`iron golem`, `slime`) for everything else, in
  both runtimes.

Blocks and items are values: `typeOf(v)` yields the Skript type
name of a block, an item, an entity or an inventory (`grass block`,
`dirt`, `player`, `chest inventory`), and comparing it against an
`item("...")` literal is the supported way to test what a block
or item is. Nothing else has a type: for a number, a text, a
location, a world, a boss bar or an offline player who is away
there is no value. A block or item used as text reads as that name.
For an entity, compare the type as text:
`equals(fmt(typeOf(e)), str("zombie"))`. Skript reads a bare
`zombie` in a command, and in an event with an entity of its
own such as `on spawn`, as the zombie of that event, so
`equals(typeOf(e), item("zombie"))` is false there. It works in
functions and in damage and death events (all probed), and
everywhere in the engine. Some kinds have a
[name of their own](entity-types.md), like `TNT`.
Function parameters and return types accept the singular types
`block`, `item` and `entity` (no plurals in this slice). One
typing quirk, pinned by a load error on the real Skript:
`typeOf(...)` yields a _type value_, not a text — a function
returning it must declare the `object` return type; it still
prints as the type's name inside strings. In Skript the type of an
entity's type is that type again; in the engine it has no value.

`examples/gameplay.ts` exercises all of this — dirt cannot be
broken and stone cannot be placed (both cancelled), clicks are
announced with their block and item labels, and damage is
reported, cancelled for one named bot and halved for another —
and `examples/behavior/gameplay.behavior.ts` drives real bots
through it (digging, placing, clicking, fighting) and asserts
both the messages and the resulting world state (block gone or
still there, health lost or not) under both runtimes.

## Event filters and more events

The filtered event forms are core language too, along with
the clicked-entity value and five more events — pickup, drop,
respawn, and bed enter/leave. Everything below was verified
against the real Skript 2.17.1: the header shapes by probe
scripts at load time, the matching by watching sandbox mobs
hurt each other, and the full set by a mineflayer behavior
test under both runtimes.

**Filters.** A filter is a trailing options object on the
event builders. Skript's filtered headers are _literal type
lists_ in the script text, not runtime expressions, so the
filter values are the type **names** as plain strings — one
name or an array — never expressions (an expression would
falsely promise that variables work in a header). The slots
are named after the header positions:

- `onBlockBreak(body, { block })` / `onBlockPlace` — the
  `of` slot: `on block break of stone or cobblestone:`. Both also run
  for buckets, item frames and paintings, without a filter or
  with their name in it, and some values are missing then: see
  [Block changes](block-changes.md#onblockbreak-and-onblockplace-see-some-of-this).
- `onDamage(body, { victim, attacker })` — `of` and `by`:
  `on damage of player by zombie:`. Either side may be
  filtered alone — a by-only header (`on damage by zombie:`)
  parses and works, which the probe pinned before the API
  allowed it.
- `onRightClick` / `onLeftClick(body, { block, entity, item })`
  — `on` (clicked block _or_ clicked entity; both together
  are rejected) and `with` (the item in hand):
  `on right click on villager:`, `on left click with stick:`.
- `onPickup` / `onDrop(body, { item })` — `on pick up of
  wheat:`, `on drop of egg or compass:`.

Matching is by Skript type name — the same names `typeOf()`
prints and `item("...")` literals use (`stone`,
`grass block`, `zombie`, `player`); a list joins as `a or b`
or `a, b or c` in the header. Every slot present must match,
and a slot whose value the event does not have never matches:
an attacker filter stays silent for fall damage, a block
filter for an air click. The engine evaluates the same rule
over its Bukkit values when an event fires.

How often a click runs its handlers, clicks into the air and the engine's
`hand` option have [a page of their own](clicks.md).

**Clicked entity.** `clickedEntity()` is the entity a right
click interacted with (`clicked entity` in Skript), with no
value for block or air clicks. Right-clicking an entity has
no clicked block; the hand item is still `eventItem()`.

**The new events** are the _player_ forms, like Skript's bare
headers — verified live that the bare `on pick up` /
`on drop` do **not** fire for mobs (a zombie taking wheat
fired only Skript's explicit `entity pick up` variant, which
is not in this subset), so the engine does not dispatch
non-player pickups either:

- `onPickup` — a player picks up an item. `eventItem()` is
  the stack; `cancelEvent()` refuses the pickup.
- `onDrop` — a player drops an item. `cancelEvent()` keeps
  the item in the inventory (the behavior test tosses the
  same compass twice to prove it never left).
- `onRespawn` — a player respawns. **Not cancellable**:
  Skript rejects `cancel event` inside it at parse time.
- `onBedEnter` / `onBedLeave` — `eventBlock()` is the bed;
  entering is cancellable, leaving is not.

Fishing is deliberately not here: Skript 2.17 splits it into
state sub-events (cast / caught / hooked / bite / escape /
...), a design surface of its own, and its bite timing is
random, which makes for flaky behavior tests. Death filters
(`on death of zombie:`) are also not included: the subset's
death event is player-only while Skript's covers any entity,
so a victim filter would promise semantics the engine half
cannot have. **Update (generalized events, below):** both
gaps are closed — death is generalized to every entity with
its victim filter, the entity pickup/drop forms exist, and
the fishing family is in, with the random bite timing tamed
by the test design described there.

`examples/events2.ts` exercises all of it — filtered breaks,
places, clicks and damage reports, wheat pickups singled
out, an undroppable compass, respawns and bed use — and
`examples/behavior/events2.behavior.ts` drives a bot through
it under both runtimes.

## Event cancellation state and handler priority

Core language, like everything above: the same script runs
under Skript and under the engine. Everything here was
probed against the real Skript 2.17.1 (six one-level damage
handlers, with and without a cancelling handler among them,
a dedicated probe for the undeclared handler's dispatch
slot, plus parse probes for the header shapes).

**Reading the state.** `eventCancelled()` is the condition
`event is cancelled` (native negation `event is not
cancelled`; the `the event is cancelled` spelling also
parses but is not emitted). It is a leaf condition, so it
works in `ifElse`, in `and`/`or`/`not` logic, and as a
`whileLoop` head. What it reads is the _live_ state of the
event being handled — which, given the dispatch rule below,
means: **false when the handler starts (true when a handler
of the same slot has cancelled before), true after the
handler itself calls `cancelEvent()`, false again after
`uncancelEvent()`**. In an event that cannot be cancelled
(respawn, bed leave) it always reads false — the condition
parses there too — and outside an event (a command, a
function body) the engine reads false. One event starts out
cancelled: [a click into the air](clicks.md#clicks-into-the-air).

**Priorities.** Every event builder accepts a `priority`:
the filtered builders carry it in their filter object
(`onDamage(body, { victim: "zombie", priority: "highest" })`),
the unfiltered ones in a trailing options object
(`onJoin(body, { priority: "low" })`). The value is one of
`"lowest" | "low" | "normal" | "high" | "highest" |
"monitor"` — anything else is rejected by the builder (an
unknown level is a parse error in Skript). It emits the
header suffix `with priority <level>`, always **after**
every filter slot: `on damage of zombie with priority
highest:`. With no priority declared the header is exactly
the old form — but read the dispatch note below before
assuming where such a handler runs. There is no
`priority:` section line: that shape is a parse error in
the original.

**Dispatch order and the skip rule.** Handlers for one
event run slot by slot — **lowest → low → normal → high →
highest → monitor** — and handlers in the same slot run in
declaration order (a first join's `firstJoin` and `join`
handlers share one ladder). One probed subtlety decides
where existing code sits on that ladder: **a handler with
no priority declared dispatches in the _high_ slot, not
the normal one** — interleaved by declaration order with
the explicit-`high` handlers. Only an explicit `"normal"`
lands in the normal slot. (Probed directly: an undeclared
handler declared before an explicit-`normal` one still ran
after it, and before an explicit-`highest` one.) And once
the event is cancelled, **no later slot runs at all** —
monitor included. The handlers of **the same slot still
run**: the state is looked at once, when a slot begins
(probed with several handlers and files in one slot; they
read `eventCancelled()` as true, and one of them may
`uncancelEvent()`). So two handlers without a priority both
run, whichever of them cancels. That is the mechanic behind the
safe-zone pattern from real server work: put the guard
that cancels at an early priority (`lowest`, `low` or
`normal` — all ahead of the high slot where undeclared
handlers sit) and the XP/reward handler at `highest` or
`monitor`, and a cancelled hit never reaches the reward
handler — no per-module area checks needed. (Reading
`eventCancelled()` at the top of the late handler and
stopping is what a handler in the guard's own slot needs.) A handler body suspended by a
`wait` is the one exception to reason about: the remaining
handlers start while it waits, as under Skript, so a cancel
issued only after a wait cannot hold them back.

**One recorded divergence (cross-plugin interleaving).**
Skript registers each trigger as its own Bukkit listener at
the trigger's priority, so its handlers interleave with
_other plugins'_ listeners phase by phase. The engine
dispatches its whole handler set from its own listeners,
which are registered at Bukkit's default (normal) priority:
priorities order the script's handlers among themselves,
and the skip rule applies inside that set — including the
case where the event arrives already cancelled by an
earlier-phase plugin, in which case no handler runs — but
relative to other plugins the engine acts as one
normal-phase listener. A protection plugin that cancels at,
say, the high phase therefore cannot hold back engine
handlers the way it holds back a high-priority Skript
trigger.

`examples/priority.ts` exercises all of it — nine damage
handlers declared out of order around a low-priority guard
that cancels hits on one named bot, including an undeclared
handler pinning the high-slot rule — and
`examples/behavior/priority.behavior.ts` asserts the exact
broadcast sequence per victim (and the guarded bot's
untouched health) under both runtimes.

## More events (feedback D)

Six more event builders, all taking the standard
`(body, options?)` shape (a priority rides in the options
object, as with every unfiltered builder). The five core
headers were probed live against the real Skript 2.17.1 —
`on consume:`, `on craft:`, `on inventory drag:`,
`on projectile hit:` and `on toggle sneak:` all parse —
and the same scripts run under the engine jar from its own
Bukkit listeners.

- `onConsume` — a player consumes an item (eats or
  drinks; Bukkit `PlayerItemConsumeEvent`). `player()` is
  the consumer, `eventItem()` the consumed stack.
  **Cancellable**: cancelling leaves the item uneaten.
- `onCraft` — a player takes a crafted result out of a
  crafting inventory (Bukkit `CraftItemEvent`).
  `player()` is the clicking player, `eventItem()` the
  crafted result, `eventInventory()` the crafting
  inventory. **Cancellable**.
- `onInventoryDrag` — an inventory drag (Bukkit
  `InventoryDragEvent`); `player()`, `eventInventory()`
  and the drag values documented with the [GUI slice](items.md)
  (`eventItem()` is the post-drag cursor — see the phase
  28 notes). **Cancellable**. The builder predates this
  batch and originally took no options; it now accepts
  the standard options object like the other builders.
- `onProjectileHit` — a projectile hits something
  (Bukkit `ProjectileHitEvent`). `attacker()` is the
  shooter when it is an entity (no value for a dispenser
  shot), `victim()` the hit entity (no value for a block
  hit), `eventBlock()` the hit block (no value for an
  entity hit). **Not cancellable** in Bukkit, so no
  cancellable is packed and a `cancelEvent()` in the
  handler is a no-op — the `onRespawn` precedent.
- `onToggleSneak` — a player starts or stops sneaking
  (Bukkit `PlayerToggleSneakEvent`); fires on both
  transitions. `player()` only. **Cancellable**:
  cancelling keeps the previous sneak state.
- `onToggleSprint` — the same for sprinting, **engine-only**:
  see [Health and stamina of your own](vitals.md#sprinting).
- `onSwapHand` — a player swaps their main-hand and
  off-hand items (Bukkit `PlayerSwapHandItemsEvent`).
  `player()`, and `eventItem()` is the item moving
  **into** the main hand. **Cancellable**. **Engine-only**:
  the swap-hand event exists in Skript under no spelling
  (`on swap hand`, `on item swap`, `on hand swap`,
  `on swap`, `on offhand swap` were all tried and
  rejected), so it is registered in `ENGINE_ONLY_EVENTS`
  and scripts using it deploy IR-only, per the
  established mechanism.

`examples/events4.ts` exercises the five core events (plus
a `/ev4open` GUI command the drag test uses), and
`examples/behavior/events4.behavior.ts` drives a bot
through sneak toggles, a table-free planks craft, a GUI
drag and a skeleton's arrows under both runtimes. Consume
is covered by the golden fixture and load checks only:
mineflayer bots spawn with full hunger and vanilla
refuses to eat at full hunger, so no bot action drives
it; swap hand likewise has no bot action (mineflayer
exposes no swap-hands control) on top of being
engine-only.

## Generalized events: death, entity pickup/drop and fishing

The v0 event set started player-shaped; this section
generalizes it to the shapes the original has, all as core
language (TS API, `.sk` emitter and jar engine with identical
semantics), with every rule below probed against the real
Skript 2.17.1 — header parsing by probe scripts, runtime
matching by driving mobs, a fishing bot and console damage
on the sandbox server.

**Death covers every living entity now.** `onDeath(body)`
fires for any entity's death, and takes the victim filter
from the _Event filters_ section's family:
`onDeath(body, { victim })` — `on death of zombie or
skeleton:`. Inside, `victim()` is the dead entity and
`attacker()` is the damager of its **last damage cause**
when that cause was an entity attack — _any_ entity, probed:
a zombie killed by an iron golem reads attacker
`iron golem`, a command kill reads no attacker, a player's
sword kill reads `player`. A projectile killing blow
resolves to the shooter, exactly as in damage events: a
snow golem shot dead by a skeleton reads attacker
`skeleton` (pinned live). Three honest limits, all probed:
the header has **no attacker filter** (`on death … by
player:` does not parse in the original, so none is
offered); `player` does not exist in a death event in the
original (a parse error there — write `victim()`; for a
player victim the engine still fills the player values, so
v0 handlers keep working); and the event is not cancellable
in either runtime (a `cancelEvent()` inside is the
established no-op).

**Entity pickup and drop.** `onEntityPickup(body, { item })`
and `onEntityDrop(body, { item })` are the explicit entity
forms (`on entity pick up of wheat:`, `on entity drop of
egg:`), with the phase-16 `{ item }` filter. The new value
`eventEntity()` is the entity the event is about. The forms
differ in who they cover, exactly as probed: entity pickup
fires for **every** picker, players included (a player
pickup fires the bare form _and_ this one, with
`eventEntity()` = the player), while entity drop never
fires for a player (a player's toss is only the bare form —
the two are different Bukkit events underneath). In an
entity drop, and in `onDrop`, `droppedItemEntity()` is the dropped item as
an entity and `itemOfEntity(entity)` reads the stack it
carries (`item of event-dropped item`); the stack is also
`eventItem()`. Cancelling works in both forms. A player pickup is two
events under Skript, so a cancel in `onPickup` also keeps
`onEntityPickup` from running (probed with no priority on either).

**Fishing** is a family of state sub-events, not one event —
the original has no generic `on fishing:` at all (a parse
error). Each Bukkit fishing state has its sub-event, plus
one state-change event that fires for all of them:

| builder                | header                     | state name          |
| ---------------------- | -------------------------- | ------------------- |
| `onFishCast`           | `on fishing line cast:`    | `fishing line cast` |
| `onFishApproach`       | `on fish approaching:`     | `lured`             |
| `onFishBite`           | `on fish bite:`            | `bite`              |
| `onFishCaught`         | `on fish caught:`          | `fish caught`       |
| `onEntityHooked`       | `on entity hooked:`        | `entity caught`     |
| `onHookInGround`       | `on bobber in ground:`     | `bobber in ground`  |
| `onFishEscape`         | `on fish escape:`          | `fish escape`       |
| `onFishReelIn`         | `on fishing rod reel in:`  | `reel in`           |
| `onFishingStateChange` | `on fishing state change:` | (any)               |

The state names are what `eventFishingState()` prints;
`fishingState("bite")` builds the matching literal (unknown
names are rejected at build time), so a state-change handler
can branch: `if equals(eventFishingState(), fishingState("bite"))`.
It is the same event as the other builder's, so the two share the
priority slots: without priorities both run, whichever cancels (probed).
`fishingHook()` is the bobber (its type name prints as
`fish hook`). In the two catch states `eventEntity()` is
the caught thing: for a fish it is the item entity, and
`itemOfEntity(eventEntity())` is the caught stack; for an
entity catch it is the hooked entity (also `hookedEntity()`).
Fishing events have **no event-item** — the original rejects
it at parse time. The fishing wait-time / bite-time
expressions are not offered: they are timespan-valued, and
this subset has no timespan value type yet (the same
prerequisite as the title timings).

The bite timing is the original's random draw, so the
behavior tests tame it instead of fighting it: a deep,
wide pond (a shallow pool stalls the approach and the bite
never comes — found by probing), a Lure III rod, and the
escape tested through its deterministic route (a bite that
is not reeled in becomes an escape about a second later).

`examples/events3.ts` exercises all of it — filtered mob and
player deaths, mob and player pickups, a chicken's egg drop,
and the full fishing family with a state-change logger —
and `examples/behavior/events3.behavior.ts`,
`fishing.behavior.ts` and `fishing2.behavior.ts` drive bots
through it under both runtimes. One honest exception:
`onHookInGround` is implemented and golden-tested, but the
behavior tests do not assert it — extended probing (dry
rests, shallow water, a raised reef, wall impacts, reeling
a resting bobber, even a slime bouncing on it) never made
Bukkit produce the IN_GROUND state on demand in the test
sandbox, so there is no deterministic trigger to assert
against. Both runtimes dispatch it from the same Bukkit
event the original wraps, so it fires exactly when the
platform produces it — the original has the same platform
dependency.

## Smelt and move events

| TypeScript API                            | Emitted as                               | Tier |
| ----------------------------------------- | ---------------------------------------- | ---- |
| `onSmelt(body, { item }?)`                | `on smelt [of <types>]:`                 | core |
| `onMove(body)`                            | `on player move:`                        | core |
| `smeltedItem()`                           | `smelted item`                           | core |
| `setSmeltedItem(item)`                    | `set the smelted item to <item>`         | core |
| `eventLocation()` / `pastEventLocation()` | `event-location` / `past event-location` | core |

Semantics, probed against the real Skript 2.17.1:

- **smelt** — the `item` filter matches the **source** item
  in the furnace's input slot (`on smelt of raw iron` fires
  for raw iron, not for the iron ingot it produces).
  `eventBlock()` is the furnace block and `eventItem()` that
  block in item form; the result is the dedicated
  `smeltedItem()`, rewritable with `setSmeltedItem()`. There
  is no player. The event is cancellable: a cancelled smelt
  leaves the source in the input slot and produces no result.
  `examples/smelt.ts` exercises the rewrite and the cancel.
- **move** — fires on every position change, including
  sub-block movement (per movement packet, probed with a
  walking bot), and never for look-only changes.
  `eventLocation()` is the destination (with yaw/pitch),
  `pastEventLocation()` the origin. Cancellable — a cancelled
  move simply does not happen. The subset ships the player
  form only; the original's entity-type forms and its
  turn-around variant stay out of scope.
- **areas** — see [Areas](areas.md).
