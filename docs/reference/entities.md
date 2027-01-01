# Entity equipment, names, AI, tags, attributes and velocity

Part of the [supported subset](../reference.md).

Entity manipulation beyond health (feedback D, ext-entity
wave) is core language: the same script runs under Skript
(as emitted `.sk`) and under the engine jar. Semantics were
probed against the real Skript 2.17.1 in the sandbox (probe
rounds in the lane findings):

- **Equipment**: `equipmentOf(entity, slot)` /
  `setEquipment(entity, slot, item)` with `slot` one of
  `"helmet"`, `"chestplate"`, `"leggings"`, `"boots"`,
  `"mainhand"`, `"offhand"` (a validated literal). The armor
  slots emit the original's armor forms (`helmet of
  %entity%`, ...); the hands emit its tool forms over living
  entities (`tool of %entity%` / `offhand tool of %entity%`)
  — so for a player, `equipmentOf(p, "mainhand")` reads the
  same live hand as `toolOf(p)`, which stays as the
  player-spelled convenience. An empty slot reads as the
  `air` item (probed: the original's slot read of an empty
  slot is an amount-0 air stack — `"0 airs"` in string form;
  the engine normalizes it to the plain air item, the
  recorded G3 string-form divergence the tool reads already
  carry). A target with no equipment (a non-living entity)
  has no value, and writing to one does nothing. Setting a
  slot from an item expression with no value clears the
  slot (probed: `set boots of %entity% to air` empties it).
- **Custom name**: `customNameOf(entity)` /
  `setCustomName(entity, text)` — the entity's name-tag
  name (`custom name of %entity%`), and for a player their
  display name; `nameOf(player)` stays the account name. An
  unnamed entity's custom name has no value. Setting a name
  also makes it visible (except a player's), and an empty
  text stays an empty name. `clearCustomName(entity)` takes
  the name away and hides it (`delete custom name of random
  entity out of %entity%`: Skript mostly ignores the plain
  `delete` for a variable). It does nothing for a player;
  use `setCustomName(p, nameOf(p))`. Do not set a name
  with no value: Skript clears the name of
  `lastSpawnedEntity()` then, but mostly keeps that of an
  entity in a variable (the engine clears both).
  `customNameVisible(entity)` reads it (the original's
  `%entity%'s custom name is visible` condition, probed)
  and `setCustomNameVisible(entity, bool)` writes it
  through the original's `show / hide custom name of
  %entity%` effects — the original has **no** "set …
  visibility" form (probed: that spelling does not parse).
- **AI and scoreboard tags**: `hasAi(entity)` /
  `setAi(entity, bool)` switch a living entity's AI (a mob
  with AI off stands still and does not act), and
  `addEntityTag` / `removeEntityTag` / `hasEntityTag` edit
  and test the entity's Bukkit scoreboard tag set (the
  original's `scoreboard tags of %entity%` list). `hasEntityTag`
  ignores case, while adding and removing are exact:
  `removeEntityTag(e, "BOSS")` leaves the tag `boss` (probed).
- **General attributes**: `attributeOf(entity, name)` reads
  the **base** value and `setAttribute(entity, name,
  value)` writes the **base** value of one validated
  attribute literal (probed: the original's read ignores
  equipment and other modifiers — a zombie holding a
  sword still reads its base attack damage, and worn
  armor does not move its armor read): `"attack
  damage"`, `"movement speed"`, `"armor"`, `"armor
  toughness"`, `"knockback resistance"`, `"max health"`,
  `"attack speed"`, `"follow range"`, `"scale"`, `"step
  height"`. Values are the raw
  Bukkit attribute numbers — in particular `"max health"`
  reads **hit points** (20 for a full-health player), NOT
  the hearts of `maxHealthOf`; the other attributes are
  unitless raw values (movement speed 0.23 is a zombie's,
  attack damage is in half-hearts as Bukkit counts them).
  An entity lacking the attribute (attack damage on a cow)
  reads no value and ignores writes. The value with the
  modifiers, and modifiers of your own, are
  [engine-only](vitals.md#modifiers-of-an-attribute).
- **Velocity**: the original's velocity is a vector and the
  subset has no vector type, so reads are per-component —
  `velocityComponentOf(entity, "x" | "y" | "z")`, in blocks
  per tick — and the write takes the three components:
  `setVelocity(entity, x, y, z)` replaces the velocity
  outright, which covers the practical use (knockback /
  launching) without a vector value type.

`examples/entity.ts` exercises all of it — `/entmake`
spawns and dresses a zombie (AI frozen, iron helmet /
chestplate / sword, name "Boss Zombie", tag "boss", attack
damage 5, armor 2), `/entcheck` reads it back, `/entvel`
launches it and reads the components in the same trigger,
`/entstrip` renames and untags it, `/enthand` compares the
player's hand through both hand reads — and
`examples/behavior/entity.behavior.ts` drives a bot through
the whole flow under both runtimes.
