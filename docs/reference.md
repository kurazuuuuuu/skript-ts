# Supported subset (SPEC)

The full specification of what skript-ts supports: every builder in
`src/api.ts` and `src/audio-api.ts`, its semantics, and the `.sk` form it
emits if it has one. The semantics of constructs with a `.sk` form were
verified against the real Skript 2.17.1. Anything not listed here is
outside the supported subset. See the [engine documentation](engine.md) for
the engine and [verification](verification.md) for how all of this is
tested.

## The `.sk` output

The engine runs everything in this reference. What is marked _engine-only_
has no `.sk` form: the build writes only the IR for a script that uses it,
and `emit()` throws.

Which constructs have a `.sk` form is fixed. New features are engine-only,
and bugs in the others are fixed in both runtimes.
[`sk-output.json`](../tests/fixtures/sk-output.json) lists them by the name of
their node in the AST, and a test compares the list with the emitter.

## Contents

Each file below covers one area. A new feature gets a file of its own
in `docs/reference/` (Japanese: `<name>.ja.md`) and one line here.

- [When a script is loaded](reference/on-load.md) — `onLoad`, at the start
  and at a reload
- [Events](reference/events.md) — event builders and their contexts,
  gameplay events, filters, cancellation and priority, death, fishing,
  smelting and moves
- [Inside chests and bags](reference/containers.md) — ender chests, the
  items of an inventory as a list, bundles and shulker boxes
- [Areas](reference/areas.md) — named boxes that players enter and leave
- [Lethal damage](reference/lethal-damage.md) (engine-only) — the damage
  after armor, whether it kills
- [Right and left clicks](reference/clicks.md) — both hands, clicks into
  the air, the `hand` option
- [Commands](reference/commands.md) — arguments, permissions, cooldowns
- [Script load order](reference/load-order.md)
- [Effects (statements)](reference/effects.md) — the core statements,
  console commands
- [Expressions](reference/expressions.md) — the core expressions,
  arithmetic, math functions, randomness
- [Conditions](reference/conditions.md)
- [Is the player still there](reference/online.md) — `isOnline` after a wait
- [Lists, loops, while and wait](reference/lists-and-loops.md)
- [Logic in while loops](reference/while-logic.md) — `and`, `or` and `not`
  in the head
- [Variable handles](reference/variables.md)
- [Method chains](reference/method-chains.md)
- [Custom functions](reference/functions.md)
- [Text operations](reference/text.md) — and string escaping
- [Tables](reference/tables.md) — build-time read-only tables
- [Numbers from text](reference/parse-number.md) — what a player typed as a
  number
- [Time](reference/time.md) — timespans, dates, the current time
- [Items, inventories and GUIs](reference/items.md) — and enchantments
- [Item models](reference/item-models.md) (engine-only) — give any item a
  model of any resource pack
- [Entities, blocks and players as other values](reference/value-conversions.md) —
  what converts to a location or an inventory, names
- [Player state and effects](reference/player-state.md)
- [Block changes without digging or building](reference/block-changes.md) —
  buckets, pistons, explosions, liquids, fire, feet, brewing, item frames
- [Health and stamina of your own](reference/vitals.md) (engine-only) — what
  a hit really takes, sprinting, temporary modifiers, the experience bar
- [Regained health, food and exhaustion](reference/hunger.md) (engine-only)
  — what healing costs, eating, tiredness, and what a player is doing
- [Any block that changes](reference/block-watch.md) (engine-only) — one
  event for every change, crafters, campfires
- [Entities](reference/entities.md) — equipment, names, AI, tags,
  attributes and velocity
- [Facing and falling](reference/facing.md) — yaw and pitch, the fall
  distance
- [Entity type names](reference/entity-types.md) — what `typeOf` says for
  each kind, and how to compare it
- [Display entities](reference/displays.md) — floating texts, block and
  item models, their animation
- [Interaction entities](reference/interactions.md) — boxes that take clicks
- [Actors](reference/actors.md) (engine-only) — entities the engine
  puts into the world and takes out again, such as shopkeepers
- [Displays on actors](reference/actor-displays.md) (engine-only) — name
  tags, speech bubbles and marks that move along
- [Steering mobs](reference/mob-control.md) — looking, walking, targets,
  time without damage, distances
- [Reading the terrain](reference/terrain.md) — the height of the ground,
  biomes
- [Leaves decaying](reference/leaves-decay.md) — `onLeavesDecay`, keeping leaves with `cancelEvent()`
- [World operations and periodical events](reference/world.md)
- [Game rules](reference/gamerules.md) (engine-only) — read and write by name
- [Loading chunks](reference/load-chunk.md) — in the background
  (engine-only)
- [Filling boxes](reference/fill-blocks.md) — many blocks in one
  statement (engine-only)
- [Block states as text](reference/block-state.md) — read and
  write a block's state (engine-only)
- [World borders](reference/world-border.md) — size and center, at once or
  over a time
- [World paint](reference/paint.md) — shapes and fills
- [World migrations](reference/world-migrations.md) — a world as code
- [Addons](reference/addons.md) — what is imported from
  `skript-ts/addons/...`, and how to write one
- [Quests](reference/quests.md) — stages, counts and rewards
- [Bosses](reference/bosses.md) (engine-only) — phases, skills, a boss bar
  and a reward
- [Combining a quest, a boss and an NPC](reference/combining.md)
  (engine-only) — a whole story, and how its parts are joined
- [Choices in the chat](reference/choices.md) — clickable answers
  (engine-only)
- [NPCs](reference/npcs.md) — characters with a conversation
  (engine-only)
- [Particles and fireworks](reference/particles.md)
- [Sound and music](reference/audio.md)
- [Scores](reference/scores.md) (engine-only) — music that begins, ends
  and fades on bar lines, and changes without a break
- [Background music](reference/bgm.md) (engine-only) — scenes that follow
  the players from place to place
- [Display effects and boss bars](reference/titles-and-boss-bars.md) —
  titles, action bars, boss bars
- [The player list (Tab)](reference/tab-list.md) — list header and
  footer, the name in the list, the order in it (engine-only)
- [Join and quit messages](reference/join-quit-message.md) — replace
  or remove the server's join and quit lines (engine-only)
- [Resource packs](reference/resource-packs.md)
- [Cloudflare](reference/cloudflare.md) — R2 objects
- [Other plugins](reference/plugin-apis.md) (engine-only) — calling the API
  of Vault and others with `definePluginApi`
