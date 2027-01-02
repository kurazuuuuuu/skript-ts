# Items, inventories and GUIs

Part of the [supported subset](../reference.md).

Items, inventories and GUIs are core language: the same
script runs under Skript (as emitted `.sk`) and under the
engine jar. Every semantic below was probed against the
real Skript 2.17.1 (console probes plus a mineflayer bot
clicking through a live GUI; see the development log):

- **Type-name validation (feedback A7)**: `item(name)`
  takes `ItemName | (string & {})` — the canonical spaced
  lowercase names (the `ItemName` type in
  `src/item-names.ts`, generated from the Paper API
  material list) are offered as editor completions, but
  any string stays legal. At build/verify time the CLI
  checks every `item("...")` (and `give(...)`) literal
  against the canonical Bukkit material names (the list
  in `src/cli/material-names.ts`, generated from the
  Paper API jar). Normalization folds case, underscores
  vs spaces, surrounding whitespace, a leading amount
  (`3 stone`) and a `minecraft:` namespace. A **near miss**
  (edit distance at most 2 after normalization) in `item()`
  is a **build error** that prints the TypeScript call-site location
  recorded by `item()` and a did-you-mean suggestion
  (`"stnoe"` → `"stone"`). In `give()`, or behind a leading
  amount (`3 stones`), a near miss is only a warning with the
  same suggestion; but a `give()` directly in the `reward` of a quest, or in
  `defeated` of a boss counts as `item()`. Any other unknown name is a
  **warning only** (the build still exits 0 and the warnings
  ride along in the `--json` result), because Skript resolves
  aliases this list does not know and newer Minecraft versions
  add blocks. A known name with a leading amount also warns:
  Skript reads `3 stone` as a stack of 3, but the engine does
  not resolve it — use `withAmount()`, or the amount argument
  of `give()`. A name Skript would
  resolve can still be a silent no-op under the engine, which
  knows material names only. The engine therefore also logs
  **one warning per distinct name** when a name in a
  paint fill, the paint `replace` option,
  `setBlockAt`, `giveItem`, `withName`, `withLore` or
  `withAmount` resolves to no material (for the first 256
  names; later ones stay silent) — the operation
  itself stays the documented no-op.

- **Item construction** composes suffixes over any
  item-valued expression: `withName(item, nameText)`,
  `withLore(item, ...lines)` and `withAmount(item,
  countExpr)` — `<item> named <text>`, `<item> with lore
  <a> and <b>`, `<count> of <item>`. The wrappers
  materialize a real stack: a bare item name becomes a
  fresh stack, a stack is cloned and re-meta'd.
  `typeOf` of a meta'd stack is still its material.
- **Item printing**: a stack prints as its type name,
  pluralized with its amount above 1 (`3 diamond
  swords`), plus ` named <name>` when it carries a
  custom name. Lore never prints.
- **Equality**: two stacks compare by type + amount plus
  a **directional** meta match: the right-hand stack is
  a pattern, and every meta field it specifies — a name
  (compared case-**sensitively**), lore lines, an
  enchantment set — must be matched exactly by the
  left-hand stack, while fields it does not specify
  leave the left free. A bare `item("stone")` on the left
  is one stone without any of them, so it does not equal 5
  stones on the right. So an enchanted, named stack
  `is` a plain one, but not the other way round; and
  when the pattern is enchanted, extra enchantments on
  the left fail the match too. A stack compared against
  an item _literal_ (or a type name) specifies no meta,
  so `eventItem() is item("stone")` ignores meta
  entirely. (A phase-17 summary described this rule as
  symmetric both-carry; direction probes in phase 28
  corrected it.)
- **Meta reads**: `nameOf(item)` is the custom name — no
  value when the item is unnamed (for an inventory it is
  the title; for a player, their name; for others see
  [Entities, blocks and players as other
  values](value-conversions.md)). `loreOf(item)`
  is the lore lines as a list — no value when there is
  no lore. `amountOf(item)` is the stack size (for a
  list value it is the list size, like the original's
  generic amount expression).
- **Meta statements**: `setItemName(var, text)`,
  `setItemLore(var, ...lines)` and `setItemAmount(var,
  count)` rewrite the item a scalar variable holds
  (`set name of {v} to ...` and friends). A variable
  holding a bare type name is materialized first; a
  variable with no item value is left untouched.
  An amount loses its fraction (2.9 is 2) and is never
  below 0, here and in `withAmount`; a name with no value
  leaves the item as it is, here and in `withName`.
  `giveItem(player, item)` hands an item-valued
  expression (meta included) to a player. Overflow
  **differs between the runtimes**. Under the engine,
  if the item does not fit — in whole or in part — the
  part that does not fit drops naturally at the
  player's feet, so it can be picked back up once
  space exists (the engine drops exactly the un-fitted
  remainder reported by the inventory add, in pieces of
  at most 64). Under
  Skript, an item given to a full inventory
  **vanishes** (probed on Skript 2.17.1; `examples/giveoverflow.ts` and
  `examples/behavior/giveoverflow.behavior.ts` pin
  both). Plain `give(player, name, amount)` differs from
  `giveItem` here: what does not fit **vanishes in both
  runtimes** — the engine discards the un-fitted remainder
  of `give()` instead of dropping it (measured in the
  engine; the same suite's second phase pins both modes).
  Shops and rewards that must not lose the overflow should
  use `giveItem`, whose engine remainder lands at the
  player's feet. A `give` in `defeated` of a
  [boss](bosses.md) already works like that.
- **Item models (engine-only)**: `withItemModel(item, model)`
  and `setItemModel(var, model)` change the `item_model`
  component in the same two ways; see
  [Item models](item-models.md).
- **Hidden item tags (engine-only)**: names and lore
  can be faked by a modified client, so authenticity
  markers live in the item's PersistentDataContainer,
  which Skript cannot access at all — the three tag
  builders are engine builtins, and a script using any
  of them deploys IR-only. `setItemTag(var, key, value)`
  writes a tag into the item a scalar variable holds
  (mirroring `setItemName`: a bare type name is
  materialized first, a variable with no item value is
  a no-op, and a value that is not text / number /
  boolean is a no-op). `itemTag(item, key)` reads the
  tag value back — no value when the tag is missing,
  the item has no meta, or the value is not an item.
  `hasItemTag(item, key)` is the leaf-condition form —
  false in exactly those cases. Keys are validated at
  build time: lowercase `[a-z0-9._-]` only; the engine
  namespaces every key with the plugin's own
  NamespacedKey (`skript-ts`), so script tags can
  neither collide with nor read another plugin's tags.
  Type mapping: text -> PDC `STRING`, number -> PDC
  `DOUBLE`, boolean -> PDC `BYTE` (1/0, read back as a
  boolean). Tags persist through the engine's variable
  store: the `__item` encoding carries them alongside
  material / amount / name / lore, so a tagged stack in
  a global variable keeps its tags across restarts;
  saves written before tags existed have no tag field
  and still decode (as untagged stacks).
  `examples/itemtags.ts` exercises all of it — a
  `/tagitem` command that stamps a sword with a text,
  a number and a boolean tag, and a `/tagcheck` command
  that reads them back and branches on `hasItemTag` —
  and `examples/behavior/itemtags.behavior.ts` drives a
  bot through the flow under the engine.
- **Chunk tags (engine-only)**: the chunk counterpart
  of the hidden item tags, with the same rules — a
  script using any of them deploys IR-only, keys are
  validated at build time (lowercase `[a-z0-9._-]`
  only), the engine namespaces every key with the
  plugin's own NamespacedKey (`skript-ts`), and the
  type mapping is identical (text -> `STRING`, number
  -> `DOUBLE`, boolean -> `BYTE` 1/0). The subset has
  no chunk value type, so the target is a **location
  or a block** expression (an entity target resolves
  via its location) and the chunk containing it is the
  tag's home: `setChunkTag(target, key, value)` writes
  (a value that is not text / number / boolean is a
  no-op), `chunkTag(target, key)` reads (no value when
  the tag is missing), `hasChunkTag(target, key)` is
  the leaf-condition form, and `deleteChunkTag(target,
  key)` removes a tag. Access **never force-loads a
  chunk**: Bukkit's chunk PersistentDataContainer is
  only available on loaded chunks, so a target in an
  unloaded chunk reads as no value / false and writes
  are no-ops. Persistence is delegated to the world
  data — Bukkit saves a chunk's PDC with the chunk —
  so a record such as "a block was placed in this
  chunk" survives restarts without growing
  `variables.json`. `examples/chunktags.ts` exercises
  it — a `/chunkmark` command that places a stone block
  and stamps its chunk with a text, a number and a
  boolean tag, and a `/chunkcheck` command that reads
  them back, branches on `hasChunkTag`, and deletes
  the text tag — and
  `examples/behavior/chunktags.behavior.ts` drives a
  bot through the flow under the engine.
- **Per-player sidebars (engine-only)**: Skript core has
  no sidebar / scoreboard-objective syntax at all (the
  sidebar forms in the wild belong to addons), so — like
  the phase 26 HTTP client — the sidebar builders are a
  skript-ts engine extension and a script using any of
  them deploys IR-only. `setSidebar(player, title,
  ...lines)` replaces the player's WHOLE sidebar in one
  statement: HUDs are redrawn wholesale, so there is
  deliberately no line-at-a-time setter, and lines are
  addressed by 1-based position for reading back. At
  most 15 lines are shown (the vanilla sidebar limit);
  extra lines are dropped from the end. A line with no
  value renders as an empty line, keeping positions
  stable; other values render through the usual text
  path, so `&` / § formatting behaves exactly like
  `send`. Duplicate and empty lines are fine — the
  engine's scoreboard entry names are internal keys and
  the visible text rides on each score's custom name,
  with the score numbers hidden. `clearSidebar(player)`
  removes the sidebar and restores the server's main
  scoreboard. Setting a sidebar replaces the player's
  scoreboard, so it competes with any other plugin that
  assigns one (PlaceholderAPI displays and the like);
  clearing cannot restore another plugin's board.
  Nothing is persisted: quitting forgets the sidebar
  and a script reload clears every player's sidebar.
  The read-back forms are `sidebarTitleOf(player)` (the
  current title text, no value when there is none),
  `sidebarLine(player, n)` (the 1-based line's text, no
  value out of range), `sidebarLineCount(player)` (no
  value when there is no sidebar) and the leaf
  condition `hasSidebar(player)`.
  `examples/sidebar.ts` exercises all of it — `/sbset`
  sets a colored title and four lines (a duplicate and
  an empty line among them), `/sbread` reads everything
  back, `/sbclear` removes it — and
  `examples/behavior/sidebar.behavior.ts` drives a bot
  through the flow under the engine, observing the
  state through the read-back expressions (mineflayer
  cannot fully parse the 1.21 score packets' custom
  display names).
- **Held items**: `toolOf(player)` is the item in the
  main hand of a player or another living entity (`tool of %player%`, Skript's
  player-tool expression) and `offHandToolOf(player)` the
  item in the off hand (`offhand tool of %player%`). An
  empty hand reads as the `air` item (the tool expressions
  have a value for an empty hand; event-item does not).
  They read the live hand wherever a player value exists;
  in a block break the main-hand read is the digging tool,
  where `eventItem()` is the broken block instead (see
  [Gameplay events](events.md#gameplay-events)).
- **Inventories as values**: `chestInventory(rows[,
  title])` creates a fresh virtual chest inventory that
  exists independently of any player (more than 6 rows are
  6; with fewer than 1 the engine makes 1 row, while Skript
  ends the script there); `currentInventoryOf(player)` is the inventory
  the player is viewing (their own crafting inventory
  when nothing is open, as in the original);
  `eventInventory()` is the top inventory of an
  inventory event. `slotItem(inv, slot)` reads a
  0-based slot — an in-range empty slot reads as an
  **air item of amount 0** (it is set, its type is air;
  an out-of-range slot has no value) — and
  `setSlot(inv, slot, item)` writes one — a player used
  as the inventory means their own inventory, and a
  valueless item clears the slot. An item with no item form
  (`wall torch`, `potted allium`) clears it too, as in
  Skript (probed for slots and equipment): it is a value in
  Skript, but writing it to a slot or the equipment leaves
  air there, and giving one hands over nothing. The cursor
  is engine-only — Skript has no cursor syntax to probe —
  and writing one there clears it too (measured on the
  engine, covered by `gui2cursor`). The same goes for an
  unset value — there is no warning either way, so a slot
  you mean to keep is only written with a real item. `openInventory(player,
  inv)` shows an inventory value; `openGui(player,
  rows[, title])` builds and opens a chest GUI in one
  statement; `closeInventory(player)` closes the view.
  An inventory in a text says whose it is: `inventory of Alex`,
  `inventory of 'chest' at 0.5, 64.5, 0.5 in world 'world'`, or
  `inventory of <none>` for one that a script made. `nameOf` of
  it is its title, which it has only while somebody looks at it.
- **Inventory events**: `onInventoryClick` fires for
  every inventory click, in script GUIs and vanilla
  containers alike. Inside, `eventItem()` is the clicked
  slot's item (no value for an empty slot),
  `eventInventory()` the view's top inventory,
  `clickedSlotIndex()` the slot's index within the
  inventory that was clicked (a click in the player's
  own bottom inventory counts from its top-left), and
  `clickedRawSlotIndex()` the index within the whole
  view. `cancelEvent()` inside is the standard GUI
  guard: a cancelled click moves nothing.
  `onInventoryClose` fires when a view closes, by
  script or by the player.
- **GUI identity (engine-only)**: a title is not an
  identity. `nameOf(eventInventory())` reads the real
  title of _any_ inventory, so a player-renamed chest
  titled `Shop Menu` is indistinguishable from the
  script's own shop GUI — a click handler guarding on
  the title alone can be spoofed. The unspoofable form
  is a **handle**: `guiHandle(id)` builds a typed
  identifier (the id is a non-empty string), and
  passing it as `openGui(player, rows[, title], gui)`'s
  fourth argument registers the opened GUI under that
  id in the engine's own registry — a value no player
  action can forge, because it never comes from the
  inventory itself. Inside inventory events,
  `guiEventIs(handle)` is true exactly when the event's
  inventory is a script GUI registered with that id,
  and `guiEventId()` reads the registered id as text
  (no value when the event's inventory is not a tagged
  script GUI — an untagged GUI, a vanilla container, or
  a renamed lookalike). Matching is always by handle /
  id, never by title text. The identity lives in the
  engine, so all three constructs are **engine-only**:
  scripts using them deploy IR-only, and the tagged
  open is a distinct statement kind so that plain
  untagged `openGui` stays core language.
  `examples/guiidentity.ts` exercises it — a tagged
  `/shopgui` and an untagged `/plaingui` with the same
  title report different identities — and
  `examples/behavior/guiidentity.behavior.ts` drives a
  bot through both under the engine.
- **Inventory operations**: `hasItem(target, item)`
  tests whether an inventory holds at least the item
  pattern's amount (`<target> has <item>`; negated
  `<target> does not have <item>`), and
  `itemCountIn(target, item)` counts the matching
  items (`amount of <item> in <target>`). Matching is
  the directional rule from Equality above: a bare
  pattern matches named stacks, a named pattern
  matches only its own. A player target reads the
  player's whole inventory — main storage, armor and
  offhand all count. Entities and blocks with an inventory
  work as well ([details](value-conversions.md)). `removeItem(target, item)`
  removes up to the pattern's amount in slot order
  and `removeAllItems(target, item)` removes every
  match (`remove <item> from <target>` / `remove all
  <item> from <target>`); a remove that asks for more
  than the inventory holds is partial — it removes
  what exists and never fails. `canHoldItem(target,
  item)` (`<target> can hold <item>`; negated `can't
  hold`) applies the original's stricter capacity
  rule instead: only the 36 storage slots count
  (armor and offhand never do), an empty slot fits a
  full max-size stack of the pattern's material, and
  a partial stack only takes more of an exactly
  similar stack (meta equal both ways) — an empty
  inventory holds 2304 diamonds but only 36 diamond
  swords. Air fits even into a full one, and nothing else into the
  crafting grid that `currentInventoryOf` gives with nothing open. `freeSpaceFor(target, item)` returns that
  capacity as a number, but the original has **no
  expression** for it (every free-space amount form
  failed to parse in probes), so it is
  **engine-only**: scripts using it deploy IR-only.
  All of the above was probed against the real
  Skript 2.17.1.

One model boundary, as with texts: display names and
lore are components in Skript and §-coded strings in
the engine, converted at the meta boundary — the
formatting a player sees agrees, and plain-text reads
(the name without codes) match.

`examples/gui.ts` exercises all of it — a `/gem`
command that builds a named, lored sword through the
meta statements, a `/geminfo` read-back, and a `/menu`
chest GUI guarded by its click handler — and
`examples/behavior/gui.behavior.ts` drives a bot
through the whole flow under both runtimes, including
the cancelled click that keeps the GUI's diamond out
of the bot's inventory.

Phase 28 (GUI slice 2) adds drags, slot add/remove and
enchantments, all probed against the real Skript
2.17.1:

- **Drag events**: `onInventoryDrag` fires for every
  inventory drag. `eventInventory()` is the view's top
  inventory (even for bottom-only drags) and
  `eventItem()` is the cursor item as it will be
  **after** the drag — an air item of amount 0, never
  no-value, when the drag distributes everything.
  `draggedSlots()` is the list of slot values that
  actually receive items, loopable with `loopList`;
  `slotIndexOf(slotValue)` is a slot's index within
  its own inventory (bottom slots use the player
  inventory's numbering). `cancelEvent()` stops the
  distribution — but cancelling **clicks** does not: a
  GUI whose click handler cancels everything still
  lets drags through (the original has the same hole,
  and the behavior test pins it). No event value
  exposes the drag's button or mode in the original.
  `clickedClickType()` reads a click event's type
  (`left mouse button`, `left mouse button with
  shift`, `drop key`, …).
- **Slot / inventory add and remove**:
  `addToSlot(inv, slot, item)`, `removeFromSlot(inv,
  slot, item)`, `addToInventory(inv, item)` and
  `removeFromInventory(inv, item)` are the original's
  generic add/remove changers, restricted to item
  operands (a bare number is a build-time error, like
  the original's load error). Slot add onto an empty
  slot is a set: it may exceed the material max and is
  uncapped in a player inventory, but caps at 99 in a
  chest-like inventory. Onto an occupied slot it
  merges only similar stacks — similarity is the
  symmetric both-carry rule over name, lore and
  enchantments, and the result keeps the slot stack's
  meta — capped at the material max, which can shrink
  an over-max stack; anything else silently drops the
  operand. Inventory add merges similar partial stacks
  in slot order, then fills empty slots at the
  material max, then silently drops the remainder.
  Removes match by material only (meta is ignored on
  both sides) and empty the slot they drain.
- **Enchantments**: `withEnchantment(itemLiteral,
  name, level)` composes the literal suffix
  (`diamond sword of sharpness 5`); in a literal chain
  the suffix order is count, item, enchantments, name,
  lore — the name-first order parses but silently
  evaluates to no value. Names are the space forms
  (`fire aspect`, `binding curse`); the level is a
  build-time integer. `enchantItem(var, name, level)`
  and `enchantSlot(inv, slot, name, level)` are the
  effect form for variable-held and slotted items:
  incompatible enchantments and over-cap levels apply,
  and level 0 removes. `enchantmentLevelOf(item,
  name)` reads a level (no value when absent) and
  `enchantmentsOf(item)` the print forms as a list
  (`sharpness 5`; the curses print as `curse of
  binding` / `curse of vanishing`). Enchanted items in
  variables persist across a server restart in both
  runtimes. List machinery is not limited to list
  variables: `loopList` and `listSize` accept any
  list-valued expression, such as `draggedSlots()`.
- **Cursor (engine-only)**: the original has no cursor
  syntax at all — every spelling is a parse error, and
  the click / drag events reject the cursor
  event-value — so `eventCursor()` (a click or drag
  event's pre-click / pre-drag cursor item, no value
  when empty) and `setCursorItem(player, item)` are
  engine builtins: building such a script for Skript
  is a build-time error. Inside a click or drag event
  the replacement is applied as the event completes —
  the event's own cursor setter does not survive the
  click's resolution on Paper (probed: the server sent
  the replacement, then a resync whose carried item
  was the vanilla click outcome), so the engine sets
  the clicker's cursor a tick later; anywhere else it
  sets the player's cursor directly.

`examples/gui2.ts` and `examples/behavior/gui2.behavior.ts`
cover all of it under both runtimes;
`examples/gui2cursor.ts` and its behavior test cover
the cursor slice under the engine.

Still out of scope (recorded, not forgotten):
meta beyond name, lore, amount and enchantments
(durability, item flags, custom model data), and the
drag's button/mode (not exposed by the original).
