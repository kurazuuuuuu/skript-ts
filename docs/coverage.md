# Skript coverage

Standard Skript 2.17.1 syntax on Paper 1.21.11, counted 2027-01-01, against skript-ts. Generated from `docs/coverage/skript-2.17.1.json` by `tools/coverage/generate.ts`; do not edit the tables by hand.

## How this was counted

- Unit: one registered Skript syntax: events per registration (one class can register many events), other categories per implementation class; pattern variants count once. Denominator is the union of Skript's legacy and modern registries. Deprecated elements are included. Elements requiring another plugin and non-Skript origins are excluded.
- Target: Skript 2.17.1 on Paper 1.21.11, the verified pair. The denominator was read mechanically from a real server running only Paper and Skript, via the registries Skript itself exposes (`tools/coverage/extract.sh`, a manual command; it is not part of CI). Addon syntax is therefore absent by construction.
- Parser-level constructs Skript does not register as syntax — variables (`{name}`, `{name::*}`), `and`/`or`/`not` logic, and calls to script-defined functions — are outside the denominator by construction. Builders exist for all of them (`variable()`, `and()`/`or()`/`not()`, `call()`); they are simply not countable units here. Bare `stop` is the registered `EffExit` syntax and is counted (as partial: numbered and all-sections forms cannot be written). `return` inside a function is registered (`EffReturn`) but Skript does not retain it as a trigger item, so it stays at `emitted` on golden-test evidence.
- `verified`: a behavior suite asserts this construct's result. The suite and the asserting snippet are recorded in Evidence (suite name, then the snippet in backticks). Verified is granted only by a recorded judgement tied to corpus evidence (the construct, as parsed by the real Skript from a sample's emitted `.sk`), never by presence alone.
- `executed`: the construct occurs in a sample's emitted `.sk` and that sample has a behavior suite that runs in Skript mode (engine-only-guarded suites do not count), so the sample is load-checked and deployed on a real server under Skript in `verify` (its handlers may also fire from other suites' activity), but no suite was found to assert its result — and not every handler or branch in such a sample is necessarily fired by its suite. When in doubt, entries stay here.
- `emitted`: written, with golden-test evidence (the class occurs in a sample's emitted `.sk` and that sample has a golden fixture, or a judgement records golden evidence), but no behavior suite runs it.
- `partial`: only some forms can be written; the note says which cannot.
- `missing`: no written evidence found that it can be written as `.sk` (no builder in a sample, corpus entry, or golden fixture). This is a conservative lower bound: generic escape hatches such as `call(name, ...)` for function names, or `defineExtension()` raw text, may still emit some of these; they do not count as writable here. (A few constructs also exist only as engine-only builders — marked engine-only in the reference docs — and intentionally have no `.sk` form; engine-only builders still count as missing here.)
- Maintenance: if a behavior suite is renamed or removed, re-run `tools/coverage/extract.sh` (a manual server run) and regenerate; do not hand-edit the JSON or tables, or the evidence will drift from what was measured. The evidence snippets are matched against the suites as a failure only there, when the data is rebuilt; `pnpm test` matches them too but only warns, so editing a suite's wording never blocks unrelated work.
- Writable = verified + executed + emitted. Partial is never counted as writable.
- Engine: there is no per-entry engine column. The same behavior suites also run under the engine in `verify`, so a verified/executed entry's suites are sample-level engine evidence, not a per-construct engine guarantee.
- Policy: new features are added to the engine only; covering every Skript syntax in `.sk` is not a goal. This table only records what is evidenced writable today and what is not. See [where a feature goes](extensions.md#where-a-feature-goes).

## Summary

| Category | Total | verified | executed | emitted | partial | missing | Writable | Verified |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Events | 181 | 23 | 13 | 0 | 2 | 143 | 19.9% | 12.7% |
| Conditions | 163 | 12 | 0 | 0 | 2 | 149 | 7.4% | 7.4% |
| Effects | 144 | 21 | 1 | 1 | 6 | 115 | 16.0% | 14.6% |
| Expressions | 521 | 63 | 57 | 0 | 6 | 395 | 23.0% | 12.1% |
| Sections & structures | 20 | 6 | 1 | 0 | 1 | 12 | 35.0% | 30.0% |
| Functions | 45 | 13 | 0 | 0 | 0 | 32 | 28.9% | 28.9% |
| Types | 135 | 32 | 32 | 0 | 0 | 71 | 47.4% | 23.7% |
| **Total** | 1209 | 170 | 104 | 1 | 17 | 917 | 22.7% | 14.1% |


## Events

| Name | Class | Patterns | Status | Builder | Suites | Evidence | Note |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| anvil-damage | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| anvil-prepare | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| aoe-cloud-effect | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| arm-swing | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| armor-change | ch.njol.skript.events.EvtPlayerArmorChange | 2 | missing |  |  |  |  |
| at-time | ch.njol.skript.events.EvtAtTime | 1 | missing |  |  |  |  |
| attempt-attack | ch.njol.skript.events.EvtAttemptAttack | 2 | missing |  |  |  |  |
| bat-toggle-sleep | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| beacon-change-effect | ch.njol.skript.lang.util.SimpleEvent | 3 | missing |  |  |  |  |
| beacon-effect | ch.njol.skript.events.EvtBeaconEffect | 3 | missing |  |  |  |  |
| beacon-toggle | ch.njol.skript.events.EvtBeaconToggle | 3 | missing |  |  |  |  |
| bed-enter | ch.njol.skript.lang.util.SimpleEvent | 2 | verified | onBedEnter | events2 | events2.behavior.ts:`await waitNew(bot, m, "EvBot entered bed", 10_000);` |  |
| bed-leave | ch.njol.skript.lang.util.SimpleEvent | 2 | verified | onBedLeave | events2 | events2.behavior.ts:`await waitNew(bot, m, "EvBot left bed", 10_000);` |  |
| bell-resonate | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| bell-ring | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| block-damage | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| block-drop | ch.njol.skript.events.EvtBlock | 1 | missing |  |  |  |  |
| block-fertilize | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| block-growth | ch.njol.skript.events.EvtPlantGrowth | 1 | missing |  |  |  |  |
| book-edit | ch.njol.skript.events.EvtBookEdit | 1 | missing |  |  |  |  |
| book-sign | ch.njol.skript.events.EvtBookSign | 1 | missing |  |  |  |  |
| break-mine | ch.njol.skript.events.EvtBlock | 1 | verified | onBlockBreak | blockchanges, events2, gameplay | gameplay.behavior.ts:`expectBlock(bot, bx, by - 1, bz, null);` |  |
| broadcast | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| bucket-empty | ch.njol.skript.lang.util.SimpleEvent | 2 | executed | onBucketEmpty | blockchanges |  |  |
| bucket-fill | ch.njol.skript.lang.util.SimpleEvent | 2 | executed | onBucketFill | blockchanges |  |  |
| burn | ch.njol.skript.events.EvtBlock | 1 | executed | onBlockBurn | blockchanges |  |  |
| can-build-check | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| chunk-generate | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| chunk-load | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| chunk-unload | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| click | ch.njol.skript.events.EvtClick | 2 | verified | onRightClick/onLeftClick | clicks, events2, gameplay, interactions | gameplay.behavior.ts:`await waitNew(bot, m, "GameBot right clicked grass block with stick",` |  |
| combust | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| connect | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| consume | ch.njol.skript.events.EvtItem | 1 | executed | onConsume | events4 |  |  |
| craft | ch.njol.skript.events.EvtItem | 1 | verified | onCraft | events4 | events4.behavior.ts:`await waitNew(bot, m, "crafted oak planks");` |  |
| creeper-power | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| damage | ch.njol.skript.events.EvtDamage | 1 | verified | onDamage | entitytypes, events2, gameplay, interactions, priority | gameplay.behavior.ts:`expectHealth(plain, 20 - amt * 2 - 1.5, 20 - amt * 2 + 0.01, "PlainBot` |  |
| death | ch.njol.skript.events.EvtEntity | 1 | verified | onDeath | death, events3, fishing, fishing2, gameplay, quest | death.behavior.ts:`await bot.waitForMessage(/死亡回数は 1 回です/);` |  |
| dispense | ch.njol.skript.events.EvtItem | 1 | missing |  |  |  |  |
| drop | ch.njol.skript.events.EvtItem | 1 | verified | onDrop | events2, events3, fishing, fishing2, itemedges | events2.behavior.ts:`await waitNew(bot, m, "dropped stick by EvBot", 10_000);` |  |
| egg-throw | ch.njol.skript.lang.util.SimpleEvent | 2 | missing |  |  |  |  |
| elytra-boost | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| enchant | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| enchant-prepare | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| enderman-enrage | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| endermansheepsilverfishfalling-block | ch.njol.skript.events.EvtEntityBlockChange | 8 | executed |  | blockchanges |  |  |
| entity-dismount | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| entity-jump | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| entity-mount | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| entity-shoot-bow | ch.njol.skript.events.EvtEntityShootBow | 1 | missing |  |  |  |  |
| entity-transform | ch.njol.skript.events.EvtEntityTransform | 1 | missing |  |  |  |  |
| experience-change | ch.njol.skript.events.EvtExperienceChange | 1 | missing |  |  |  |  |
| experience-cooldown-change | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| experience-spawn | ch.njol.skript.events.EvtExperienceSpawn | 2 | missing |  |  |  |  |
| explode | ch.njol.skript.lang.util.SimpleEvent | 1 | executed | onExplode | blockchanges |  |  |
| explosion-prime | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| fade | ch.njol.skript.events.EvtBlock | 1 | missing |  |  |  |  |
| firework-explode | ch.njol.skript.events.EvtFirework | 1 | missing |  |  |  |  |
| first-join | ch.njol.skript.events.EvtFirstJoin | 1 | verified | onFirstJoin | welcome | welcome.behavior.ts:`await bot.waitForMessage(/ようこそ SkriptBot さん、初めての参加です！/);` |  |
| flight-toggle | ch.njol.skript.lang.util.SimpleEvent | 2 | missing |  |  |  |  |
| flow | ch.njol.skript.lang.util.SimpleEvent | 2 | executed | onBlockFlow | blockchanges |  |  |
| form | ch.njol.skript.events.EvtBlock | 1 | missing |  |  |  |  |
| gliding-state-change | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| grow | ch.njol.skript.events.EvtGrow | 4 | missing |  |  |  |  |
| hand-item-swap | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| harvest-block | ch.njol.skript.events.EvtHarvestBlock | 1 | missing |  |  |  |  |
| heal | ch.njol.skript.events.EvtHealing | 2 | missing |  |  |  |  |
| horse-jump | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| hunger-meter-change | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| ignition | ch.njol.skript.lang.util.SimpleEvent | 1 | executed | onBlockIgnite | blockchanges |  |  |
| inventory-click | ch.njol.skript.events.EvtItem | 1 | verified | onInventoryClick | gui, gui2 | gui.behavior.ts:`await waitNew(bot, mark, "clicked 13 raw 13 item=diamond named Menu Ge` |  |
| inventory-close | ch.njol.skript.lang.util.SimpleEvent | 1 | verified | onInventoryClose | gui | gui.behavior.ts:`await waitNew(bot, mark, "closed Shop Menu");` |  |
| inventory-drag | ch.njol.skript.lang.util.SimpleEvent | 1 | verified | onInventoryDrag | events4, gui2 | events4.behavior.ts:`await waitNew(bot, m, "inventory dragged");` |  |
| inventory-item-move | ch.njol.skript.lang.util.SimpleEvent | 2 | missing |  |  |  |  |
| inventory-open | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| inventory-pickup | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| inventory-slot-change | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| item-break | ch.njol.skript.lang.util.SimpleEvent | 2 | missing |  |  |  |  |
| item-damage | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| item-despawn | ch.njol.skript.events.EvtItem | 2 | missing |  |  |  |  |
| item-mend | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| item-merge | ch.njol.skript.events.EvtItem | 2 | missing |  |  |  |  |
| item-spawn | ch.njol.skript.events.EvtItem | 1 | missing |  |  |  |  |
| join | ch.njol.skript.lang.util.SimpleEvent | 1 | verified | onJoin | display, functions, gameplay, lists, varhandles, welcome | varhandles.behavior.ts:`await bot.waitForMessage("balance=100");` |  |
| jump | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| kick | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| language-change | ch.njol.skript.lang.util.SimpleEvent | 2 | missing |  |  |  |  |
| leash-unleash | ch.njol.skript.events.EvtLeash | 1 | missing |  |  |  |  |
| leaves-decay | ch.njol.skript.lang.util.SimpleEvent | 1 | executed | onLeavesDecay | leavesdecay |  |  |
| level-change | ch.njol.skript.events.EvtLevel | 1 | missing |  |  |  |  |
| lightning-strike | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| move-on | ch.njol.skript.events.EvtMoveOn | 1 | missing |  |  |  |  |
| move-rotate | ch.njol.skript.events.EvtMove | 3 | partial | onMove |  |  | entity-type and turn-around forms cannot be written (player-move form only) |
| on-brewing-complete | org.skriptlang.skript.bukkit.brewing.elements.events.EvtBrewingComplete | 1 | executed |  | blockchanges |  |  |
| on-brewing-fuel | org.skriptlang.skript.bukkit.brewing.elements.events.EvtBrewingFuel | 2 | missing |  |  |  |  |
| on-brewing-start | org.skriptlang.skript.bukkit.brewing.elements.events.EvtBrewingStart | 1 | missing |  |  |  |  |
| on-bucket-catch-entity | org.skriptlang.skript.bukkit.fishing.elements.events.EvtBucketEntity | 1 | missing |  |  |  |  |
| on-chat | ch.njol.skript.lang.util.SimpleEvent | 1 | verified | onChat | chatlog, gameplay, loadorder1, logic, parsenumber, rawtexts | logic.behavior.ts:`await bot.waitForMessage("pong");` |  |
| on-command | org.skriptlang.skript.bukkit.command.elements.events.EvtCommand | 1 | missing |  |  |  |  |
| on-entity-breed | org.skriptlang.skript.bukkit.breeding.elements.events.EvtBreed | 1 | missing |  |  |  |  |
| on-entity-potion-effect | org.skriptlang.skript.bukkit.potion.elements.events.EvtEntityPotion | 1 | missing |  |  |  |  |
| on-fishing | org.skriptlang.skript.bukkit.fishing.elements.events.EvtFish | 9 | verified | onFishCast/onFishCaught | events3, fishing, fishing2, timespan | fishing.behavior.ts:`await waitNew(bot, m, "fish cast (hook: fish hook)", 10_000);` |  |
| on-fuel-burn | org.skriptlang.skript.bukkit.block.furnace.elements.events.EvtFurnace | 1 | missing |  |  |  |  |
| on-furnace-item-extract | org.skriptlang.skript.bukkit.block.furnace.elements.events.EvtFurnace | 1 | missing |  |  |  |  |
| on-loot-generate | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| on-love-mode-enter | ch.njol.skript.lang.util.SimpleEvent | 2 | missing |  |  |  |  |
| on-pathfind | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| on-player-gamemode-change | org.skriptlang.skript.bukkit.entity.player.elements.events.EvtPlayerGameModeChange | 1 | missing |  |  |  |  |
| on-player-input | org.skriptlang.skript.bukkit.input.elements.events.EvtPlayerInput | 2 | missing |  |  |  |  |
| on-player-pick-item | org.skriptlang.skript.bukkit.entity.player.elements.events.EvtPlayerPickItem | 4 | missing |  |  |  |  |
| on-sign-change | ch.njol.skript.lang.util.SimpleEvent | 2 | missing |  |  |  |  |
| on-smelt | org.skriptlang.skript.bukkit.block.furnace.elements.events.EvtFurnace | 2 | verified | onSmelt | smelt | smelt.behavior.ts:`await waitNew(bot.messages, mark, "smelted gold ingot");` |  |
| on-start-smelt | org.skriptlang.skript.bukkit.block.furnace.elements.events.EvtFurnace | 2 | missing |  |  |  |  |
| on-unknown-command-execution | org.skriptlang.skript.bukkit.command.elements.events.EvtUnknownCommand | 1 | missing |  |  |  |  |
| on-world-border-bounds-change | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| on-world-border-bounds-finish-change | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| on-world-border-center-change | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| periodical | ch.njol.skript.events.EvtPeriodical | 2 | verified | every | displays, world | world.behavior.ts:`if (gap < 2_000 \|\| gap > 5_500) {` |  |
| physics | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| pick-up | ch.njol.skript.events.EvtItem | 1 | verified | onPickup | events2, events3, fishing, fishing2, giveoverflow | events2.behavior.ts:`await waitNew(bot, m, "picked wheat by EvBot", 10_000);` |  |
| pig-zap | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| piglin-barter | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| piston-extend | ch.njol.skript.lang.util.SimpleEvent | 1 | executed | onPistonExtend | blockchanges |  |  |
| piston-retract | ch.njol.skript.lang.util.SimpleEvent | 1 | executed | onPistonRetract | blockchanges |  |  |
| place | ch.njol.skript.events.EvtBlock | 1 | verified | onBlockPlace | blockchanges, events2, gameplay | gameplay.behavior.ts:`expectBlock(bot, cx + 1, cy, cz, "dirt");` |  |
| player-chunk-enter | ch.njol.skript.events.EvtPlayerChunkEnter | 1 | missing |  |  |  |  |
| player-deep-sleep | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| player-pickup-arrow | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| player-trade | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| player-world-change | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| portal | ch.njol.skript.events.EvtPortal | 2 | missing |  |  |  |  |
| portal-create | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| portal-enter | ch.njol.skript.lang.util.SimpleEvent | 2 | missing |  |  |  |  |
| prepare-craft | ch.njol.skript.events.EvtItem | 1 | missing |  |  |  |  |
| pressure-plate-trip | ch.njol.skript.events.EvtPressurePlate | 2 | executed | onPressurePlate | blockchanges |  |  |
| projectile-collide | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| projectile-hit | ch.njol.skript.lang.util.SimpleEvent | 1 | verified | onProjectileHit | events4 | events4.behavior.ts:`await waitNew(bot, m, "projectile hit", 30_000);` |  |
| quit | ch.njol.skript.lang.util.SimpleEvent | 1 | verified | onQuit | displays, music | displays.behavior.ts:`await until("the display left with the guest", async () => (await coun` |  |
| ready-arrow | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| redstone | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| resource-pack-request-response | ch.njol.skript.events.EvtResourcePackResponse | 2 | missing |  |  |  |  |
| respawn | ch.njol.skript.lang.util.SimpleEvent | 1 | verified | onRespawn | events2 | events2.behavior.ts:`await waitNew(bot, m, "EvBot respawned", 20_000);` |  |
| resurrect-attempt | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| riptide | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| script-loadunload | ch.njol.skript.events.EvtScript | 2 | partial | onLoad |  |  | unload form cannot be written (load form only) |
| send-command-list | ch.njol.skript.events.EvtPlayerCommandSend | 2 | missing |  |  |  |  |
| server-list-ping | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| server-startstop | ch.njol.skript.events.EvtSkript | 2 | missing |  |  |  |  |
| sheep-regrow-wool | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| shoot | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| slime-split | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| sneak-toggle | ch.njol.skript.lang.util.SimpleEvent | 2 | verified | onToggleSneak | events4 | events4.behavior.ts:`await waitNew(bot, m, "sneak toggled");` |  |
| spawn | ch.njol.skript.events.EvtEntity | 1 | missing |  |  |  |  |
| spawn-change | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| spectate | ch.njol.skript.events.EvtSpectate | 3 | missing |  |  |  |  |
| sponge-absorb | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| spread | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| sprint-toggle | ch.njol.skript.lang.util.SimpleEvent | 2 | missing |  |  |  |  |
| stonecutter-recipe-select | ch.njol.skript.events.EvtItem | 1 | missing |  |  |  |  |
| stop-using-item | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| swim-toggle | ch.njol.skript.lang.util.SimpleEvent | 2 | missing |  |  |  |  |
| system-time | ch.njol.skript.events.EvtRealTime | 1 | missing |  |  |  |  |
| tame | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| target | ch.njol.skript.events.EvtEntityTarget | 2 | missing |  |  |  |  |
| teleport | ch.njol.skript.events.EvtTeleport | 1 | missing |  |  |  |  |
| tool-change | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| vault-display-item | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| vehicle-collision | ch.njol.skript.events.EvtVehicleCollision | 3 | missing |  |  |  |  |
| vehicle-create | ch.njol.skript.lang.util.SimpleEvent | 2 | missing |  |  |  |  |
| vehicle-damage | ch.njol.skript.lang.util.SimpleEvent | 2 | missing |  |  |  |  |
| vehicle-destroy | ch.njol.skript.lang.util.SimpleEvent | 2 | missing |  |  |  |  |
| vehicle-enter | ch.njol.skript.lang.util.SimpleEvent | 2 | missing |  |  |  |  |
| vehicle-exit | ch.njol.skript.lang.util.SimpleEvent | 2 | missing |  |  |  |  |
| vehicle-move | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| villager-career-change | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
| weather-change | ch.njol.skript.events.EvtWeatherChange | 1 | missing |  |  |  |  |
| world-init | ch.njol.skript.events.EvtWorld | 1 | missing |  |  |  |  |
| world-load | ch.njol.skript.events.EvtWorld | 1 | missing |  |  |  |  |
| world-save | ch.njol.skript.events.EvtWorld | 1 | missing |  |  |  |  |
| world-unload | ch.njol.skript.events.EvtWorld | 1 | missing |  |  |  |  |
| zombie-break-door | ch.njol.skript.lang.util.SimpleEvent | 1 | missing |  |  |  |  |
## Conditions

| Name | Class | Patterns | Status | Builder | Suites | Evidence | Note |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| ai | ch.njol.skript.conditions.CondAI | 2 | missing |  |  |  |  |
| allay-can-duplicate | ch.njol.skript.conditions.CondAllayCanDuplicate | 2 | missing |  |  |  |  |
| alphanumeric | ch.njol.skript.conditions.CondAlphanumeric | 2 | missing |  |  |  |  |
| anchor-works | ch.njol.skript.conditions.CondAnchorWorks | 1 | missing |  |  |  |  |
| brewing-consume | org.skriptlang.skript.bukkit.brewing.elements.conditions.CondBrewingConsume | 2 | missing |  |  |  |  |
| can-age | org.skriptlang.skript.bukkit.breeding.elements.conditions.CondCanAge | 2 | missing |  |  |  |  |
| can-breed | org.skriptlang.skript.bukkit.breeding.elements.conditions.CondCanBreed | 2 | missing |  |  |  |  |
| can-fly | ch.njol.skript.conditions.CondCanFly | 2 | missing |  |  |  |  |
| can-hold | ch.njol.skript.conditions.CondCanHold | 2 | verified | canHoldItem | conversions, inventory, itemedges | inventory.behavior.ts:`"invcheck: can2171 yes",` |  |
| can-pick-up-items | ch.njol.skript.conditions.CondCanPickUpItems | 2 | missing |  |  |  |  |
| can-see | ch.njol.skript.conditions.CondCanSee | 4 | missing |  |  |  |  |
| cancelled | ch.njol.skript.conditions.CondCancelled | 2 | verified | eventCancelled | priority | priority.behavior.ts:`await waitForPrio(observer, m, "[prio] low-2 saw cancelled for GuardBo` |  |
| chance | ch.njol.skript.conditions.CondChance | 1 | verified | chance | random | random.behavior.ts:`await bot.waitForMessage("chancebounds: never=0 always=50");` |  |
| changed-side | org.skriptlang.skript.bukkit.block.sign.elements.conditions.CondChangedSide | 4 | missing |  |  |  |  |
| chat-colors | ch.njol.skript.conditions.CondChatColors | 2 | missing |  |  |  |  |
| chat-filtering | ch.njol.skript.conditions.CondChatFiltering | 2 | missing |  |  |  |  |
| chat-visibility | ch.njol.skript.conditions.CondChatVisibility | 5 | missing |  |  |  |  |
| compare | ch.njol.skript.conditions.CondCompare | 24 | partial | equals |  |  | between form cannot be written (nor past/future tense forms) |
| damage-cause | ch.njol.skript.conditions.CondDamageCause | 1 | missing |  |  |  |  |
| date | ch.njol.skript.conditions.CondDate | 2 | missing |  |  |  |  |
| elytra-boost-consume | ch.njol.skript.conditions.CondElytraBoostConsume | 2 | missing |  |  |  |  |
| enderman-stared-at | ch.njol.skript.conditions.CondEndermanStaredAt | 2 | missing |  |  |  |  |
| entity-is-in-liquid | ch.njol.skript.conditions.CondEntityIsInLiquid | 2 | missing |  |  |  |  |
| entity-is-wet | ch.njol.skript.conditions.CondEntityIsWet | 2 | missing |  |  |  |  |
| entity-storage-is-full | ch.njol.skript.conditions.CondEntityStorageIsFull | 4 | missing |  |  |  |  |
| entity-unload | ch.njol.skript.conditions.CondEntityUnload | 2 | missing |  |  |  |  |
| equip-comp-damage | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.conditions.CondEquipCompDamage | 2 | missing |  |  |  |  |
| equip-comp-dispensable | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.conditions.CondEquipCompDispensable | 4 | missing |  |  |  |  |
| equip-comp-interact | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.conditions.CondEquipCompInteract | 2 | missing |  |  |  |  |
| equip-comp-shearable | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.conditions.CondEquipCompShearable | 2 | missing |  |  |  |  |
| equip-comp-swap-equipment | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.conditions.CondEquipCompSwapEquipment | 2 | missing |  |  |  |  |
| fishing-lure | org.skriptlang.skript.bukkit.fishing.elements.conditions.CondFishingLure | 2 | missing |  |  |  |  |
| from-mob-spawner | ch.njol.skript.conditions.CondFromMobSpawner | 4 | missing |  |  |  |  |
| glowing-text | org.skriptlang.skript.bukkit.block.sign.elements.conditions.CondGlowingText | 2 | missing |  |  |  |  |
| goat-has-horns | ch.njol.skript.conditions.CondGoatHasHorns | 2 | missing |  |  |  |  |
| has-boss-bar-flag | org.skriptlang.skript.bukkit.bossbar.elements.conditions.CondHasBossBarFlag | 6 | verified | bossBarCreatesFog | bossbar | bossbar.behavior.ts:`"BB4 fog=on",` |  |
| has-client-weather | ch.njol.skript.conditions.CondHasClientWeather | 2 | missing |  |  |  |  |
| has-custom-model-data | ch.njol.skript.conditions.CondHasCustomModelData | 2 | missing |  |  |  |  |
| has-item-cooldown | ch.njol.skript.conditions.CondHasItemCooldown | 4 | missing |  |  |  |  |
| has-line-of-sight | ch.njol.skript.conditions.CondHasLineOfSight | 3 | missing |  |  |  |  |
| has-loot-table | org.skriptlang.skript.bukkit.loottables.elements.conditions.CondHasLootTable | 2 | missing |  |  |  |  |
| has-metadata | ch.njol.skript.conditions.CondHasMetadata | 2 | missing |  |  |  |  |
| has-persistent-data-tag | org.skriptlang.skript.bukkit.pdc.elements.conditions.CondHasPersistentDataTag | 2 | missing |  |  |  |  |
| has-potion | org.skriptlang.skript.bukkit.potion.elements.conditions.CondHasPotion | 4 | missing |  |  |  |  |
| has-resource-pack | ch.njol.skript.conditions.CondHasResourcePack | 2 | missing |  |  |  |  |
| has-scoreboard-tag | ch.njol.skript.conditions.CondHasScoreboardTag | 2 | verified | displayTagged | displays, interactions | displays.behavior.ts:`expect("it stayed", await count(bot, beside), 1);` |  |
| ignition-process | ch.njol.skript.conditions.CondIgnitionProcess | 3 | missing |  |  |  |  |
| incendiary | ch.njol.skript.conditions.CondIncendiary | 3 | missing |  |  |  |  |
| is-adult | org.skriptlang.skript.bukkit.breeding.elements.conditions.CondIsAdult | 2 | missing |  |  |  |  |
| is-alive | ch.njol.skript.conditions.CondIsAlive | 2 | missing |  |  |  |  |
| is-baby | org.skriptlang.skript.bukkit.breeding.elements.conditions.CondIsBaby | 2 | missing |  |  |  |  |
| is-banned | ch.njol.skript.conditions.CondIsBanned | 4 | missing |  |  |  |  |
| is-block | ch.njol.skript.conditions.CondIsBlock | 2 | missing |  |  |  |  |
| is-block-redstone-powered | ch.njol.skript.conditions.CondIsBlockRedstonePowered | 4 | missing |  |  |  |  |
| is-blocking | ch.njol.skript.conditions.CondIsBlocking | 2 | missing |  |  |  |  |
| is-burning | ch.njol.skript.conditions.CondIsBurning | 2 | missing |  |  |  |  |
| is-charged | ch.njol.skript.conditions.CondIsCharged | 2 | missing |  |  |  |  |
| is-charging-fireball | ch.njol.skript.conditions.CondIsChargingFireball | 2 | missing |  |  |  |  |
| is-climbing | ch.njol.skript.conditions.CondIsClimbing | 2 | missing |  |  |  |  |
| is-command-block-conditional | ch.njol.skript.conditions.CondIsCommandBlockConditional | 2 | missing |  |  |  |  |
| is-custom-name-visible | ch.njol.skript.conditions.CondIsCustomNameVisible | 4 | verified | customNameVisible | conversions, entity | entity.behavior.ts:`await bot.waitForMessage("entcheck: vis=on");` |  |
| is-dancing | ch.njol.skript.conditions.CondIsDancing | 2 | missing |  |  |  |  |
| is-dashing | ch.njol.skript.conditions.CondIsDashing | 2 | missing |  |  |  |  |
| is-divisible-by | ch.njol.skript.conditions.CondIsDivisibleBy | 4 | missing |  |  |  |  |
| is-eating | ch.njol.skript.conditions.CondIsEating | 2 | missing |  |  |  |  |
| is-edible | ch.njol.skript.conditions.CondIsEdible | 2 | missing |  |  |  |  |
| is-enchanted | org.skriptlang.skript.bukkit.enchantments.elements.conditions.CondIsEnchanted | 2 | missing |  |  |  |  |
| is-fire-resistant | ch.njol.skript.conditions.CondIsFireResistant | 2 | missing |  |  |  |  |
| is-flammable | ch.njol.skript.conditions.CondIsFlammable | 2 | missing |  |  |  |  |
| is-flying | ch.njol.skript.conditions.CondIsFlying | 2 | missing |  |  |  |  |
| is-frozen | ch.njol.skript.conditions.CondIsFrozen | 2 | missing |  |  |  |  |
| is-fuel | ch.njol.skript.conditions.CondIsFuel | 2 | missing |  |  |  |  |
| is-gliding | ch.njol.skript.conditions.CondIsGliding | 2 | missing |  |  |  |  |
| is-hand-raised | ch.njol.skript.conditions.CondIsHandRaised | 8 | missing |  |  |  |  |
| is-in-love | org.skriptlang.skript.bukkit.breeding.elements.conditions.CondIsInLove | 2 | missing |  |  |  |  |
| is-in-open-water | org.skriptlang.skript.bukkit.fishing.elements.conditions.CondIsInOpenWater | 2 | missing |  |  |  |  |
| is-infinite | ch.njol.skript.conditions.CondIsInfinite | 2 | missing |  |  |  |  |
| is-interactable | ch.njol.skript.conditions.CondIsInteractable | 2 | missing |  |  |  |  |
| is-invisible | ch.njol.skript.conditions.CondIsInvisible | 2 | missing |  |  |  |  |
| is-invulnerable | ch.njol.skript.conditions.CondIsInvulnerable | 2 | missing |  |  |  |  |
| is-jumping | ch.njol.skript.conditions.CondIsJumping | 2 | missing |  |  |  |  |
| is-left-handed | ch.njol.skript.conditions.CondIsLeftHanded | 2 | missing |  |  |  |  |
| is-loaded | ch.njol.skript.conditions.CondIsLoaded | 5 | partial | chunkLoaded |  |  | script and world loaded forms cannot be written |
| is-lootable | org.skriptlang.skript.bukkit.loottables.elements.conditions.CondIsLootable | 2 | missing |  |  |  |  |
| is-occluding | ch.njol.skript.conditions.CondIsOccluding | 2 | missing |  |  |  |  |
| is-of-type | ch.njol.skript.conditions.CondIsOfType | 2 | missing |  |  |  |  |
| is-on-ground | ch.njol.skript.conditions.CondIsOnGround | 2 | missing |  |  |  |  |
| is-online | ch.njol.skript.conditions.CondIsOnline | 2 | verified | isOnline | online | online.behavior.ts:`const answered = back.waitForMessage("online after wait: here");` |  |
| is-op | ch.njol.skript.conditions.CondIsOp | 2 | verified | isOp | chatlog, conversions, logic | logic.behavior.ts:`await bot.waitForMessage("hi, boss");` |  |
| is-passable | ch.njol.skript.conditions.CondIsPassable | 2 | missing |  |  |  |  |
| is-pathfinding | ch.njol.skript.conditions.CondIsPathfinding | 2 | missing |  |  |  |  |
| is-persistent | ch.njol.skript.conditions.CondIsPersistent | 2 | missing |  |  |  |  |
| is-playing-dead | ch.njol.skript.conditions.CondIsPlayingDead | 2 | missing |  |  |  |  |
| is-plugin-enabled | ch.njol.skript.conditions.CondIsPluginEnabled | 3 | missing |  |  |  |  |
| is-poisoned | org.skriptlang.skript.bukkit.potion.elements.conditions.CondIsPoisoned | 2 | missing |  |  |  |  |
| is-potion-ambient | org.skriptlang.skript.bukkit.potion.elements.conditions.CondIsPotionAmbient | 2 | missing |  |  |  |  |
| is-potion-instant | org.skriptlang.skript.bukkit.potion.elements.conditions.CondIsPotionInstant | 2 | missing |  |  |  |  |
| is-preferred-tool | ch.njol.skript.conditions.CondIsPreferredTool | 4 | missing |  |  |  |  |
| is-pressing-key | org.skriptlang.skript.bukkit.input.elements.conditions.CondIsPressingKey | 4 | missing |  |  |  |  |
| is-resonating | ch.njol.skript.conditions.CondIsResonating | 2 | missing |  |  |  |  |
| is-responsive | org.skriptlang.skript.bukkit.entity.interactions.elements.conditions.CondIsResponsive | 2 | missing |  |  |  |  |
| is-riding | ch.njol.skript.conditions.CondIsRiding | 2 | missing |  |  |  |  |
| is-ringing | ch.njol.skript.conditions.CondIsRinging | 2 | missing |  |  |  |  |
| is-riptiding | ch.njol.skript.conditions.CondIsRiptiding | 2 | missing |  |  |  |  |
| is-saddled | ch.njol.skript.conditions.CondIsSaddled | 2 | missing |  |  |  |  |
| is-screaming | ch.njol.skript.conditions.CondIsScreaming | 2 | missing |  |  |  |  |
| is-script-command | org.skriptlang.skript.bukkit.command.elements.conditions.CondIsScriptCommand | 2 | missing |  |  |  |  |
| is-sedated | ch.njol.skript.conditions.CondIsSedated | 2 | missing |  |  |  |  |
| is-set | ch.njol.skript.conditions.CondIsSet | 2 | verified | isSet | blockchanges, conversions, displays, facing, gameplay, handletexts, interactions, isset, leavesdecay, mobcontrol, onload, parsenumber, quest, stale, terrain, textedges, varrestart | isset.behavior.ts:`await waitNew(bot, mark, "isset: local=unset");` |  |
| is-sheared | ch.njol.skript.conditions.CondIsSheared | 2 | missing |  |  |  |  |
| is-silent | ch.njol.skript.conditions.CondIsSilent | 2 | missing |  |  |  |  |
| is-sleeping | ch.njol.skript.conditions.CondIsSleeping | 2 | missing |  |  |  |  |
| is-slime-chunk | ch.njol.skript.conditions.CondIsSlimeChunk | 2 | missing |  |  |  |  |
| is-sneaking | ch.njol.skript.conditions.CondIsSneaking | 2 | missing |  |  |  |  |
| is-solid | ch.njol.skript.conditions.CondIsSolid | 2 | missing |  |  |  |  |
| is-spawnable | ch.njol.skript.conditions.CondIsSpawnable | 4 | missing |  |  |  |  |
| is-sprinting | ch.njol.skript.conditions.CondIsSprinting | 2 | missing |  |  |  |  |
| is-stackable | ch.njol.skript.conditions.CondIsStackable | 2 | missing |  |  |  |  |
| is-swimming | ch.njol.skript.conditions.CondIsSwimming | 2 | missing |  |  |  |  |
| is-tagged | org.skriptlang.skript.bukkit.tags.elements.conditions.CondIsTagged | 2 | missing |  |  |  |  |
| is-tameable | ch.njol.skript.conditions.CondIsTameable | 2 | missing |  |  |  |  |
| is-tamed | ch.njol.skript.conditions.CondIsTamed | 2 | missing |  |  |  |  |
| is-ticking | ch.njol.skript.conditions.CondIsTicking | 2 | missing |  |  |  |  |
| is-transparent | ch.njol.skript.conditions.CondIsTransparent | 2 | missing |  |  |  |  |
| is-unbreakable | ch.njol.skript.conditions.CondIsUnbreakable | 2 | missing |  |  |  |  |
| is-using-feature | ch.njol.skript.conditions.CondIsUsingFeature | 4 | missing |  |  |  |  |
| is-valid | ch.njol.skript.conditions.CondIsValid | 2 | missing |  |  |  |  |
| is-vector-normalized | ch.njol.skript.conditions.CondIsVectorNormalized | 2 | missing |  |  |  |  |
| is-wearing | ch.njol.skript.conditions.CondIsWearing | 2 | missing |  |  |  |  |
| is-whitelisted | ch.njol.skript.conditions.CondIsWhitelisted | 3 | missing |  |  |  |  |
| is-within | ch.njol.skript.conditions.CondIsWithin | 4 | missing |  |  |  |  |
| item-despawn | ch.njol.skript.conditions.CondItemDespawn | 4 | missing |  |  |  |  |
| item-enchantment-glint | org.skriptlang.skript.bukkit.enchantments.elements.conditions.CondItemEnchantmentGlint | 4 | missing |  |  |  |  |
| item-in-hand | ch.njol.skript.conditions.CondItemInHand | 8 | missing |  |  |  |  |
| leash-will-drop | ch.njol.skript.conditions.CondLeashWillDrop | 1 | missing |  |  |  |  |
| leashed | ch.njol.skript.conditions.CondLeashed | 2 | missing |  |  |  |  |
| lid-state | ch.njol.skript.conditions.CondLidState | 4 | missing |  |  |  |  |
| matches | ch.njol.skript.conditions.CondMatches | 2 | missing |  |  |  |  |
| minecraft-version | ch.njol.skript.conditions.CondMinecraftVersion | 1 | missing |  |  |  |  |
| panda-is-on-back | ch.njol.skript.conditions.CondPandaIsOnBack | 2 | missing |  |  |  |  |
| panda-is-rolling | ch.njol.skript.conditions.CondPandaIsRolling | 2 | missing |  |  |  |  |
| panda-is-scared | ch.njol.skript.conditions.CondPandaIsScared | 2 | missing |  |  |  |  |
| panda-is-sneezing | ch.njol.skript.conditions.CondPandaIsSneezing | 2 | missing |  |  |  |  |
| past-future | ch.njol.skript.conditions.CondPastFuture | 2 | missing |  |  |  |  |
| permission | ch.njol.skript.conditions.CondPermission | 2 | verified | hasPermission | kit | kit.behavior.ts:`await bot.waitForMessage(/権限がありません/);` |  |
| played-before | ch.njol.skript.conditions.CondPlayedBefore | 2 | missing |  |  |  |  |
| potion-has-icon | org.skriptlang.skript.bukkit.potion.elements.conditions.CondPotionHasIcon | 2 | missing |  |  |  |  |
| potion-has-particles | org.skriptlang.skript.bukkit.potion.elements.conditions.CondPotionHasParticles | 2 | missing |  |  |  |  |
| prop-cond-contains | org.skriptlang.skript.common.properties.elements.conditions.PropCondContains | 6 | verified | contains | clicks, comparisons, conversions, enderchest, entity, interactions, inventory, itemedges, numbercompare, rawtexts, terrain, text | text.behavior.ts:`await waitNew(bot, mark, "has-ell");` |  |
| prop-cond-is-empty | org.skriptlang.skript.common.properties.elements.conditions.PropCondIsEmpty | 2 | missing |  |  |  |  |
| pv-p | ch.njol.skript.conditions.CondPvP | 2 | missing |  |  |  |  |
| resource-pack | ch.njol.skript.conditions.CondResourcePack | 2 | missing |  |  |  |  |
| respawn-location | ch.njol.skript.conditions.CondRespawnLocation | 1 | missing |  |  |  |  |
| scales-with-difficulty | org.skriptlang.skript.bukkit.damagesource.elements.conditions.CondScalesWithDifficulty | 4 | missing |  |  |  |  |
| script-loaded | ch.njol.skript.conditions.CondScriptLoaded | 2 | missing |  |  |  |  |
| starts-ends-with | ch.njol.skript.conditions.CondStartsEndsWith | 2 | verified | startsWith/endsWith | rawtexts, text, textedges | text.behavior.ts:`await waitNew(bot, mark, "starts-he");` |  |
| strider-is-shivering | ch.njol.skript.conditions.CondStriderIsShivering | 2 | missing |  |  |  |  |
| text-display-has-drop-shadow | org.skriptlang.skript.bukkit.entity.displays.text.elements.conditions.CondTextDisplayHasDropShadow | 4 | missing |  |  |  |  |
| text-display-see-through-blocks | org.skriptlang.skript.bukkit.entity.displays.text.elements.conditions.CondTextDisplaySeeThroughBlocks | 2 | missing |  |  |  |  |
| tooltip | ch.njol.skript.conditions.CondTooltip | 4 | missing |  |  |  |  |
| was-indirect | org.skriptlang.skript.bukkit.damagesource.elements.conditions.CondWasIndirect | 2 | missing |  |  |  |  |
| will-hatch | ch.njol.skript.conditions.CondWillHatch | 1 | missing |  |  |  |  |
| within-radius | ch.njol.skript.conditions.CondWithinRadius | 2 | missing |  |  |  |  |
## Effects

| Name | Class | Patterns | Status | Builder | Suites | Evidence | Note |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| action-bar | org.skriptlang.skript.bukkit.text.elements.effects.EffActionBar | 1 | verified | sendActionBar | display | display.behavior.ts:`await bot.waitForActionBarText("Action Two", 10_000, barMark);` |  |
| allay-can-duplicate | ch.njol.skript.effects.EffAllayCanDuplicate | 2 | missing |  |  |  |  |
| allay-duplicate | ch.njol.skript.effects.EffAllayDuplicate | 1 | missing |  |  |  |  |
| allow-aging | org.skriptlang.skript.bukkit.breeding.elements.effects.EffAllowAging | 6 | missing |  |  |  |  |
| apply-bone-meal | ch.njol.skript.effects.EffApplyBoneMeal | 1 | missing |  |  |  |  |
| apply-potion-effect | org.skriptlang.skript.bukkit.potion.elements.effects.EffApplyPotionEffect | 2 | verified | applyPotion | conversions, state | state.behavior.ts:`await waitFor("regenerated to >=12 HP", () => bot.health() >= 12, 12_0` |  |
| ban | org.skriptlang.skript.bukkit.entity.player.elements.effects.EffBan | 6 | missing |  |  |  |  |
| block-update | ch.njol.skript.effects.EffBlockUpdate | 1 | missing |  |  |  |  |
| boss-bar-flags | org.skriptlang.skript.bukkit.bossbar.elements.effects.EffBossBarFlags | 6 | verified | setBossBarStyle | bossbar | bossbar.behavior.ts:`"BB3 style=6 segments",` |  |
| break-naturally | ch.njol.skript.effects.EffBreakNaturally | 1 | missing |  |  |  |  |
| breedable | org.skriptlang.skript.bukkit.breeding.elements.effects.EffBreedable | 4 | missing |  |  |  |  |
| brewing-consume | org.skriptlang.skript.bukkit.brewing.elements.effects.EffBrewingConsume | 2 | missing |  |  |  |  |
| broadcast | org.skriptlang.skript.bukkit.text.elements.effects.EffBroadcast | 1 | verified | broadcast | blockchanges, bossbar, commands, comparisons, consolehold, conversions, cooldown, display, entity, entitytypes, events2, events3, events4, fishing, fishing2, gameplay, giveoverflow, gui, handletexts, itemedges, leavesdecay, logic, memoryvar, move, oddplaces, online, orelse, priority, random, rawtexts, smelt, stale, state, table, text, textedges, texttags, time, timespan, varrestart, welcome, world | welcome.behavior.ts:`await bot.waitForMessage(/ようこそ SkriptBot さん、初めての参加です！/);` |  |
| cancel-cooldown | org.skriptlang.skript.bukkit.command.elements.effects.EffCancelCooldown | 1 | missing |  |  |  |  |
| cancel-drops | ch.njol.skript.effects.EffCancelDrops | 2 | missing |  |  |  |  |
| cancel-event | ch.njol.skript.effects.EffCancelEvent | 2 | verified | cancelEvent | blockchanges, clicks, events2, events3, fishing, fishing2, gameplay, gui, gui2, leavesdecay, move, priority, smelt | clicks.behavior.ts:`await say(mark, "protected log, item <none>");` |  |
| cancel-item-use | ch.njol.skript.effects.EffCancelItemUse | 1 | missing |  |  |  |  |
| change | ch.njol.skript.effects.EffChange | 9 | partial | set/give/add |  |  | reset form only via setDisplay glow reset (no generic reset builder) |
| charge | ch.njol.skript.effects.EffCharge | 2 | missing |  |  |  |  |
| clear-entity-storage | ch.njol.skript.effects.EffClearEntityStorage | 1 | missing |  |  |  |  |
| color-items | ch.njol.skript.effects.EffColorItems | 2 | missing |  |  |  |  |
| command | org.skriptlang.skript.bukkit.command.elements.effects.EffCommand | 3 | partial | executeConsoleCommand |  |  | player-execute form cannot be written (console forms only) |
| command-block-conditional | ch.njol.skript.effects.EffCommandBlockConditional | 1 | missing |  |  |  |  |
| connect | ch.njol.skript.effects.EffConnect | 3 | missing |  |  |  |  |
| continue | ch.njol.skript.effects.EffContinue | 2 | missing |  |  |  |  |
| copy | ch.njol.skript.effects.EffCopy | 1 | missing |  |  |  |  |
| custom-name | ch.njol.skript.effects.EffCustomName | 2 | verified | setCustomName | entity | entity.behavior.ts:`await bot.waitForMessage(/entstrip: name=Renamed/);` |  |
| dancing | ch.njol.skript.effects.EffDancing | 2 | missing |  |  |  |  |
| detonate | ch.njol.skript.effects.EffDetonate | 1 | missing |  |  |  |  |
| do-if | ch.njol.skript.effects.EffDoIf | 1 | missing |  |  |  |  |
| drop | ch.njol.skript.effects.EffDrop | 1 | verified | dropItem | conversions, giveoverflow, state | state.behavior.ts:`await bot.expectInventoryItem("diamond");` |  |
| drop-leash | ch.njol.skript.effects.EffDropLeash | 2 | missing |  |  |  |  |
| eating | ch.njol.skript.effects.EffEating | 2 | missing |  |  |  |  |
| elytra-boost-consume | ch.njol.skript.effects.EffElytraBoostConsume | 2 | missing |  |  |  |  |
| enchant | org.skriptlang.skript.bukkit.enchantments.elements.effects.EffEnchant | 3 | verified | enchantItem | gui2 | gui2.behavior.ts:`await waitNew(bot, mark, "lvl=5 list=sharpness 5 fire=");` |  |
| enderman-teleport | ch.njol.skript.effects.EffEndermanTeleport | 4 | missing |  |  |  |  |
| enforce-whitelist | ch.njol.skript.effects.EffEnforceWhitelist | 1 | missing |  |  |  |  |
| entity-unload | ch.njol.skript.effects.EffEntityUnload | 3 | missing |  |  |  |  |
| entity-visibility | ch.njol.skript.effects.EffEntityVisibility | 2 | missing |  |  |  |  |
| equip | ch.njol.skript.effects.EffEquip | 4 | missing |  |  |  |  |
| equip-comp-damageable | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.effects.EffEquipCompDamageable | 4 | missing |  |  |  |  |
| equip-comp-dispensable | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.effects.EffEquipCompDispensable | 5 | missing |  |  |  |  |
| equip-comp-interact | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.effects.EffEquipCompInteract | 5 | missing |  |  |  |  |
| equip-comp-shearable | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.effects.EffEquipCompShearable | 2 | missing |  |  |  |  |
| equip-comp-swap-equipment | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.effects.EffEquipCompSwapEquipment | 4 | missing |  |  |  |  |
| exception-debug | ch.njol.skript.effects.EffExceptionDebug | 1 | missing |  |  |  |  |
| exit | ch.njol.skript.effects.EffExit | 4 | partial | stopTrigger |  |  | numbered and all-sections exit forms cannot be written (bare stop only) |
| explode-creeper | ch.njol.skript.effects.EffExplodeCreeper | 5 | missing |  |  |  |  |
| explosion | ch.njol.skript.effects.EffExplosion | 4 | missing |  |  |  |  |
| fail-execution | org.skriptlang.skript.bukkit.command.elements.effects.EffFailExecution | 1 | missing |  |  |  |  |
| feed | ch.njol.skript.effects.EffFeed | 1 | missing |  |  |  |  |
| fire-resistant | ch.njol.skript.effects.EffFireResistant | 1 | missing |  |  |  |  |
| firework-launch | ch.njol.skript.effects.EffFireworkLaunch | 1 | missing |  |  |  |  |
| fishing-lure | org.skriptlang.skript.bukkit.fishing.elements.effects.EffFishingLure | 3 | missing |  |  |  |  |
| force-attack | ch.njol.skript.effects.EffForceAttack | 4 | missing |  |  |  |  |
| force-enchantment-glint | org.skriptlang.skript.bukkit.enchantments.elements.effects.EffForceEnchantmentGlint | 4 | missing |  |  |  |  |
| generate-loot | org.skriptlang.skript.bukkit.loottables.elements.effects.EffGenerateLoot | 1 | missing |  |  |  |  |
| glowing-text | org.skriptlang.skript.bukkit.block.sign.elements.effects.EffGlowingText | 2 | missing |  |  |  |  |
| goat-horns | ch.njol.skript.effects.EffGoatHorns | 4 | missing |  |  |  |  |
| goat-ram | ch.njol.skript.effects.EffGoatRam | 2 | missing |  |  |  |  |
| handedness | ch.njol.skript.effects.EffHandedness | 1 | missing |  |  |  |  |
| health | ch.njol.skript.effects.EffHealth | 5 | partial | heal |  |  | damage and repair forms cannot be written (heal form only) |
| hide-player-from-server-list | ch.njol.skript.effects.EffHidePlayerFromServerList | 2 | missing |  |  |  |  |
| ignite | ch.njol.skript.effects.EffIgnite | 3 | missing |  |  |  |  |
| incendiary | ch.njol.skript.effects.EffIncendiary | 3 | missing |  |  |  |  |
| insert-entity-storage | ch.njol.skript.effects.EffInsertEntityStorage | 1 | missing |  |  |  |  |
| invisible | ch.njol.skript.effects.EffInvisible | 2 | missing |  |  |  |  |
| invulnerability | ch.njol.skript.effects.EffInvulnerability | 2 | missing |  |  |  |  |
| item-despawn | ch.njol.skript.effects.EffItemDespawn | 3 | missing |  |  |  |  |
| keep-inventory | ch.njol.skript.effects.EffKeepInventory | 2 | missing |  |  |  |  |
| kick | org.skriptlang.skript.bukkit.entity.player.elements.effects.EffKick | 1 | missing |  |  |  |  |
| kill | ch.njol.skript.effects.EffKill | 1 | missing |  |  |  |  |
| knockback | ch.njol.skript.effects.EffKnockback | 1 | missing |  |  |  |  |
| leash | ch.njol.skript.effects.EffLeash | 3 | missing |  |  |  |  |
| lid-state | ch.njol.skript.effects.EffLidState | 2 | missing |  |  |  |  |
| lightning | ch.njol.skript.effects.EffLightning | 1 | missing |  |  |  |  |
| load-server-icon | ch.njol.skript.effects.EffLoadServerIcon | 1 | missing |  |  |  |  |
| log | ch.njol.skript.effects.EffLog | 1 | missing |  |  |  |  |
| look | ch.njol.skript.effects.EffLook | 3 | verified | lookAt | mobcontrol | mobcontrol.behavior.ts:`expect("the player looks east", Math.round((yaw! + 360) % 360), 270);` |  |
| make-adult-or-baby | org.skriptlang.skript.bukkit.breeding.elements.effects.EffMakeAdultOrBaby | 2 | missing |  |  |  |  |
| make-egg-hatch | ch.njol.skript.effects.EffMakeEggHatch | 1 | missing |  |  |  |  |
| make-fly | ch.njol.skript.effects.EffMakeFly | 3 | missing |  |  |  |  |
| make-responsive | org.skriptlang.skript.bukkit.entity.interactions.elements.effects.EffMakeResponsive | 2 | verified | setInteraction | interactions | interactions.behavior.ts:`expect("responsive", box.raw("response"), "1b");` |  |
| make-say | ch.njol.skript.effects.EffMakeSay | 2 | missing |  |  |  |  |
| message | org.skriptlang.skript.bukkit.text.elements.effects.EffMessage | 1 | verified | send | boolcond, chatlog, clicks, commands, consolecmd, consolehold, conversions, customitems, death, display, displays, enderchest, entity, events4, facing, fontui, functions, gameplay, giveoverflow, gui2, interactions, inventory, isset, kit, lists, loadorder1, logic, math, mobcontrol, move, numbercompare, online, onload, parsenumber, quest, random, sorted, stale, state, terrain, text, time, uuidof, varhandles, varindex, varrestart, welcome, whilelogic, world, worldborder | logic.behavior.ts:`await bot.waitForMessage("pong");` |  |
| op | ch.njol.skript.effects.EffOp | 1 | missing |  |  |  |  |
| open-book | ch.njol.skript.effects.EffOpenBook | 1 | missing |  |  |  |  |
| open-inventory | ch.njol.skript.effects.EffOpenInventory | 9 | partial | openGui/openInventory |  |  | crafting table, anvil, hopper, dropper and dispenser open forms cannot be written |
| panda-on-back | ch.njol.skript.effects.EffPandaOnBack | 2 | missing |  |  |  |  |
| panda-rolling | ch.njol.skript.effects.EffPandaRolling | 2 | missing |  |  |  |  |
| panda-sneezing | ch.njol.skript.effects.EffPandaSneezing | 2 | missing |  |  |  |  |
| pathfind | ch.njol.skript.effects.EffPathfind | 2 | verified | moveTo | mobcontrol | mobcontrol.behavior.ts:`if (!(await test(bot, "entity @e[tag=mc-guard,x=900.5,y=-60,z=908.5,distance=..4]"))) {` |  |
| persistent | ch.njol.skript.effects.EffPersistent | 3 | verified | spawnTextDisplay | displays, interactions | displays.behavior.ts:`expect("not saved", sign.raw("Bukkit.persist"), "0b");` |  |
| play-effect | org.skriptlang.skript.bukkit.particles.elements.effects.EffPlayEffect | 4 | missing |  |  |  |  |
| play-sound | ch.njol.skript.effects.EffPlaySound | 2 | verified | playSound | conversions, music, state | state.behavior.ts:`const packet = await bot.waitForSoundNear(pos.x, pos.y, pos.z, 3, 10_0` |  |
| player-info-visibility | ch.njol.skript.effects.EffPlayerInfoVisibility | 2 | missing |  |  |  |  |
| playing-dead | ch.njol.skript.effects.EffPlayingDead | 4 | missing |  |  |  |  |
| poison | org.skriptlang.skript.bukkit.potion.elements.effects.EffPoison | 2 | missing |  |  |  |  |
| potion-ambient | org.skriptlang.skript.bukkit.potion.elements.effects.EffPotionAmbient | 1 | missing |  |  |  |  |
| potion-icon | org.skriptlang.skript.bukkit.potion.elements.effects.EffPotionIcon | 2 | missing |  |  |  |  |
| potion-infinite | org.skriptlang.skript.bukkit.potion.elements.effects.EffPotionInfinite | 1 | missing |  |  |  |  |
| potion-particles | org.skriptlang.skript.bukkit.potion.elements.effects.EffPotionParticles | 2 | missing |  |  |  |  |
| push | ch.njol.skript.effects.EffPush | 2 | missing |  |  |  |  |
| pv-p | ch.njol.skript.effects.EffPvP | 2 | missing |  |  |  |  |
| register-tag | org.skriptlang.skript.bukkit.tags.elements.effects.EffRegisterTag | 1 | missing |  |  |  |  |
| release-entity-storage | ch.njol.skript.effects.EffReleaseEntityStorage | 1 | missing |  |  |  |  |
| replace | ch.njol.skript.effects.EffReplace | 6 | verified | replaceFirstIn/replaceAllIn | text | text.behavior.ts:`await waitNew(bot, mark, "first=bonana");` |  |
| reset-title | org.skriptlang.skript.bukkit.text.elements.effects.EffResetTitle | 2 | verified | clearTitle/resetTitle | display | display.behavior.ts:`await bot.waitForTitleClear(false, 10_000, clearMark);` |  |
| respawn | ch.njol.skript.effects.EffRespawn | 1 | missing |  |  |  |  |
| return | ch.njol.skript.effects.EffReturn | 1 | emitted | returnValue |  |  | golden-tested (tests/golden/functions.test.ts); Skript does not retain return as a trigger item for the corpus walk |
| ring | ch.njol.skript.effects.EffRing | 2 | missing |  |  |  |  |
| rotate | org.skriptlang.skript.bukkit.misc.elements.effects.EffRotate | 4 | missing |  |  |  |  |
| run | ch.njol.skript.effects.EffRun | 2 | missing |  |  |  |  |
| screaming | ch.njol.skript.effects.EffScreaming | 4 | missing |  |  |  |  |
| script-file | ch.njol.skript.effects.EffScriptFile | 3 | missing |  |  |  |  |
| send-block-change | ch.njol.skript.effects.EffSendBlockChange | 2 | missing |  |  |  |  |
| send-resource-pack | ch.njol.skript.effects.EffSendResourcePack | 2 | missing |  |  |  |  |
| send-title | org.skriptlang.skript.bukkit.text.elements.effects.EffSendTitle | 2 | verified | sendTitle | display, timespan | display.behavior.ts:`await bot.waitForTitleTimes(10, 100, 20, 10_000, timeMark);` |  |
| shear | ch.njol.skript.effects.EffShear | 2 | missing |  |  |  |  |
| silence | ch.njol.skript.effects.EffSilence | 4 | missing |  |  |  |  |
| sort | ch.njol.skript.effects.EffSort | 1 | missing |  |  |  |  |
| sprinting | ch.njol.skript.effects.EffSprinting | 4 | missing |  |  |  |  |
| stop-server | ch.njol.skript.effects.EffStopServer | 2 | missing |  |  |  |  |
| stop-sound | ch.njol.skript.effects.EffStopSound | 2 | verified | stopSound | music | music.behavior.ts:`JSON.stringify(bot.soundStops()) ===` |  |
| strider-shivering | ch.njol.skript.effects.EffStriderShivering | 4 | missing |  |  |  |  |
| suggestion-filtering-mode | org.skriptlang.skript.bukkit.command.elements.effects.EffSuggestionFilteringMode | 3 | missing |  |  |  |  |
| swing-hand | ch.njol.skript.effects.EffSwingHand | 2 | missing |  |  |  |  |
| tame | ch.njol.skript.effects.EffTame | 1 | missing |  |  |  |  |
| teleport | org.skriptlang.skript.bukkit.entity.elements.effects.EffTeleport | 1 | verified | teleport | conversions, displays, facing, terrain | terrain.behavior.ts:`if (Math.abs(y - -49) > 0.01) throw new Error(the bot stands at ${y},` |  |
| text-display-drop-shadow | org.skriptlang.skript.bukkit.entity.displays.text.elements.effects.EffTextDisplayDropShadow | 4 | verified | setDisplay | displays | displays.behavior.ts:`expect("text shadow", sign.raw("shadow"), "1b");` |  |
| text-display-see-through-blocks | org.skriptlang.skript.bukkit.entity.displays.text.elements.effects.EffTextDisplaySeeThroughBlocks | 3 | verified | setDisplay | displays | displays.behavior.ts:`expect("see through", sign.raw("see_through"), "1b");` |  |
| toggle | ch.njol.skript.effects.EffToggle | 3 | missing |  |  |  |  |
| toggle-can-pick-up-items | ch.njol.skript.effects.EffToggleCanPickUpItems | 2 | missing |  |  |  |  |
| toggle-flight | ch.njol.skript.effects.EffToggleFlight | 2 | missing |  |  |  |  |
| tooltip | ch.njol.skript.effects.EffTooltip | 2 | missing |  |  |  |  |
| transform | ch.njol.skript.effects.EffTransform | 1 | missing |  |  |  |  |
| tree | ch.njol.skript.effects.EffTree | 2 | missing |  |  |  |  |
| vehicle | ch.njol.skript.effects.EffVehicle | 3 | executed |  | displays |  |  |
| wakeup-sleep | ch.njol.skript.effects.EffWakeupSleep | 8 | missing |  |  |  |  |
| warden-disturbance | ch.njol.skript.effects.EffWardenDisturbance | 1 | missing |  |  |  |  |
| world-border-expand | org.skriptlang.skript.bukkit.worldborder.elements.effects.EffWorldBorderExpand | 4 | partial | setBorderSize |  |  | grow/shrink by an amount and radius forms cannot be written |
| world-load | ch.njol.skript.effects.EffWorldLoad | 2 | missing |  |  |  |  |
| world-save | ch.njol.skript.effects.EffWorldSave | 1 | missing |  |  |  |  |
| zombify | ch.njol.skript.effects.EffZombify | 2 | missing |  |  |  |  |
## Expressions

| Name | Class | Patterns | Status | Builder | Suites | Evidence | Note |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| absorbed-blocks | ch.njol.skript.expressions.ExprAbsorbedBlocks | 1 | missing |  |  |  |  |
| active-item | ch.njol.skript.expressions.ExprActiveItem | 2 | missing |  |  |  |  |
| affected-entities | ch.njol.skript.expressions.ExprAffectedEntities | 1 | missing |  |  |  |  |
| age | ch.njol.skript.expressions.ExprAge | 2 | missing |  |  |  |  |
| ai | ch.njol.skript.expressions.ExprAI | 2 | verified | hasAi | conversions, entity, mobcontrol, stale | entity.behavior.ts:`await bot.waitForMessage("entcheck: ai=off");` |  |
| all-banned-entries | ch.njol.skript.expressions.ExprAllBannedEntries | 1 | missing |  |  |  |  |
| all-commands | org.skriptlang.skript.bukkit.command.elements.expressions.ExprAllCommands | 1 | missing |  |  |  |  |
| all-persistent-data-keys | org.skriptlang.skript.bukkit.pdc.elements.expressions.ExprAllPersistentDataKeys | 2 | missing |  |  |  |  |
| allay-jukebox | ch.njol.skript.expressions.ExprAllayJukebox | 2 | missing |  |  |  |  |
| alphabet-list | ch.njol.skript.expressions.ExprAlphabetList | 1 | missing |  |  |  |  |
| altitude | ch.njol.skript.expressions.ExprAltitude | 2 | missing |  |  |  |  |
| amount-of-items | ch.njol.skript.expressions.ExprAmountOfItems | 1 | verified | itemCountIn | consolehold, conversions, enderchest, inventory | inventory.behavior.ts:`"invcheck: count=7 gem=2",` |  |
| angle | ch.njol.skript.expressions.ExprAngle | 4 | missing |  |  |  |  |
| anvil-repair-cost | ch.njol.skript.expressions.ExprAnvilRepairCost | 2 | missing |  |  |  |  |
| anvil-text | ch.njol.skript.expressions.ExprAnvilText | 2 | missing |  |  |  |  |
| any-of | ch.njol.skript.expressions.ExprAnyOf | 1 | missing |  |  |  |  |
| applied-effect | ch.njol.skript.expressions.ExprAppliedEffect | 1 | missing |  |  |  |  |
| applied-enchantments | org.skriptlang.skript.bukkit.enchantments.elements.expressions.ExprAppliedEnchantments | 1 | missing |  |  |  |  |
| argb | ch.njol.skript.expressions.ExprARGB | 2 | missing |  |  |  |  |
| argument | org.skriptlang.skript.bukkit.command.elements.expressions.ExprArgument | 6 | partial | argument |  |  | last-argument and all-arguments forms cannot be written |
| arithmetic | ch.njol.skript.expressions.arithmetic.ExprArithmetic | 20 | partial | plus |  |  | power (^) form cannot be written |
| armor-change-item | ch.njol.skript.expressions.ExprArmorChangeItem | 2 | missing |  |  |  |  |
| armor-slot | ch.njol.skript.expressions.ExprArmorSlot | 2 | executed |  | entity |  |  |
| arrow-knockback-strength | ch.njol.skript.expressions.ExprArrowKnockbackStrength | 2 | missing |  |  |  |  |
| arrows-stuck | ch.njol.skript.expressions.ExprArrowsStuck | 1 | missing |  |  |  |  |
| attached-block | ch.njol.skript.expressions.ExprAttachedBlock | 2 | missing |  |  |  |  |
| attack-cooldown | ch.njol.skript.expressions.ExprAttackCooldown | 2 | missing |  |  |  |  |
| attacked | ch.njol.skript.expressions.ExprAttacked | 1 | executed |  | death, entitytypes, events2, events3, fishing, fishing2, gameplay, interactions, priority |  |  |
| attacker | ch.njol.skript.expressions.ExprAttacker | 1 | verified | attacker | events3, fishing, fishing2, gameplay, interactions, quest | events3.behavior.ts:`await waitNew(bot, m, "player died (attacker: <none>)", 20_000);` |  |
| banner-item | ch.njol.skript.expressions.ExprBannerItem | 1 | missing |  |  |  |  |
| banner-patterns | ch.njol.skript.expressions.ExprBannerPatterns | 4 | missing |  |  |  |  |
| barter-drops | ch.njol.skript.expressions.ExprBarterDrops | 1 | missing |  |  |  |  |
| barter-input | ch.njol.skript.expressions.ExprBarterInput | 1 | missing |  |  |  |  |
| beacon-effects | ch.njol.skript.expressions.ExprBeaconEffects | 2 | missing |  |  |  |  |
| beacon-range | ch.njol.skript.expressions.ExprBeaconRange | 2 | missing |  |  |  |  |
| beacon-tier | ch.njol.skript.expressions.ExprBeaconTier | 2 | missing |  |  |  |  |
| bed | ch.njol.skript.expressions.ExprBed | 2 | missing |  |  |  |  |
| beehive-flower | ch.njol.skript.expressions.ExprBeehiveFlower | 2 | missing |  |  |  |  |
| beehive-honey-level | ch.njol.skript.expressions.ExprBeehiveHoneyLevel | 2 | missing |  |  |  |  |
| biome | ch.njol.skript.expressions.ExprBiome | 2 | verified | biomeOf | terrain | terrain.behavior.ts:`await expectRun("trbiome", "biome: desert", "biome at the block: deser` |  |
| block | ch.njol.skript.expressions.ExprBlock | 2 | verified | blockAt | blockchanges, clicks, comparisons, conversions, events2, facing, gameplay, itemedges, leavesdecay, oddplaces, onload, terrain, varrestart, world | conversions.behavior.ts:`"block glass, above air",` |  |
| block-data | ch.njol.skript.expressions.ExprBlockData | 2 | executed |  | displays |  |  |
| block-hardness | ch.njol.skript.expressions.ExprBlockHardness | 2 | missing |  |  |  |  |
| block-sound | ch.njol.skript.expressions.ExprBlockSound | 2 | missing |  |  |  |  |
| block-sphere | ch.njol.skript.expressions.ExprBlockSphere | 2 | missing |  |  |  |  |
| blocks | ch.njol.skript.expressions.ExprBlocks | 6 | missing |  |  |  |  |
| book-author | org.skriptlang.skript.bukkit.item.book.elements.expressions.ExprBookAuthor | 2 | missing |  |  |  |  |
| book-pages | org.skriptlang.skript.bukkit.item.book.elements.expressions.ExprBookPages | 4 | missing |  |  |  |  |
| book-title | org.skriptlang.skript.bukkit.item.book.elements.expressions.ExprBookTitle | 2 | missing |  |  |  |  |
| boss-bar-from-entity | org.skriptlang.skript.bukkit.bossbar.elements.expressions.ExprBossBarFromEntity | 2 | missing |  |  |  |  |
| boss-bar-from-key | org.skriptlang.skript.bukkit.bossbar.elements.expressions.ExprBossBarFromKey | 1 | verified | keyedBossBar | bossbar | bossbar.behavior.ts:`"BB1 title=Alpha progress=0.25",` |  |
| break-speed | ch.njol.skript.expressions.ExprBreakSpeed | 2 | missing |  |  |  |  |
| breeding-family | org.skriptlang.skript.bukkit.breeding.elements.expressions.ExprBreedingFamily | 4 | missing |  |  |  |  |
| brewing-fuel-level | org.skriptlang.skript.bukkit.brewing.elements.expressions.ExprBrewingFuelLevel | 2 | missing |  |  |  |  |
| brewing-results | org.skriptlang.skript.bukkit.brewing.elements.expressions.ExprBrewingResults | 1 | executed | brewingResults | blockchanges |  |  |
| brewing-slot | org.skriptlang.skript.bukkit.brewing.elements.expressions.ExprBrewingSlot | 10 | missing |  |  |  |  |
| brewing-time | org.skriptlang.skript.bukkit.brewing.elements.expressions.ExprBrewingTime | 2 | missing |  |  |  |  |
| broadcast-message | org.skriptlang.skript.bukkit.misc.elements.expressions.ExprBroadcastMessage | 1 | missing |  |  |  |  |
| brushable-item | ch.njol.skript.expressions.ExprBrushableItem | 2 | missing |  |  |  |  |
| carrying-block-data | ch.njol.skript.expressions.ExprCarryingBlockData | 2 | missing |  |  |  |  |
| caught-errors | ch.njol.skript.expressions.ExprCaughtErrors | 1 | missing |  |  |  |  |
| causing-entity | org.skriptlang.skript.bukkit.damagesource.elements.expressions.ExprCausingEntity | 2 | missing |  |  |  |  |
| character-from-codepoint | ch.njol.skript.expressions.ExprCharacterFromCodepoint | 1 | missing |  |  |  |  |
| characters | ch.njol.skript.expressions.ExprCharacters | 1 | missing |  |  |  |  |
| charges | ch.njol.skript.expressions.ExprCharges | 2 | missing |  |  |  |  |
| chat-format | org.skriptlang.skript.bukkit.entity.player.elements.expressions.ExprChatFormat | 1 | missing |  |  |  |  |
| chat-message | org.skriptlang.skript.bukkit.entity.player.elements.expressions.ExprChatMessage | 1 | verified | chatMessage | chatlog, gameplay, parsenumber, rawtexts | chatlog.behavior.ts:`await bot.waitForMessage(/\[LOG\] LogBot: hello-log-check/);` |  |
| chat-recipients | org.skriptlang.skript.bukkit.entity.player.elements.expressions.ExprChatRecipients | 1 | missing |  |  |  |  |
| chest-inventory | ch.njol.skript.expressions.ExprChestInventory | 2 | verified | chestInventory | events4, fontui, gui, gui2, handletexts, itemedges | handletexts.behavior.ts:`await expectSaid("/htboxes", [` |  |
| choice-argument | org.skriptlang.skript.bukkit.command.elements.expressions.ExprChoiceArgument | 3 | missing |  |  |  |  |
| chunk | ch.njol.skript.expressions.ExprChunk | 3 | missing |  |  |  |  |
| clicked | ch.njol.skript.expressions.ExprClicked | 1 | verified | clickedEntity | clicks, events2, gameplay, gui2, interactions | events2.behavior.ts:`await waitNew(bot, m, "entity click villager / villager by EvBot", 10_000);` |  |
| client-view-distance | ch.njol.skript.expressions.ExprClientViewDistance | 2 | missing |  |  |  |  |
| cmd-cooldown-info | org.skriptlang.skript.bukkit.command.elements.expressions.ExprCmdCooldownInfo | 4 | missing |  |  |  |  |
| codepoint | ch.njol.skript.expressions.ExprCodepoint | 2 | missing |  |  |  |  |
| color-from-hex-code | org.skriptlang.skript.common.elements.expressions.ExprColorFromHexCode | 1 | missing |  |  |  |  |
| color-of | org.skriptlang.skript.bukkit.misc.elements.expressions.ExprColorOf | 2 | executed |  | display, displays |  |  |
| colored | org.skriptlang.skript.bukkit.text.elements.expressions.ExprColored | 2 | verified | colored | rawtexts, text, texttags | text.behavior.ts:`await waitNew(bot, mark, "paint: OK");` |  |
| command | org.skriptlang.skript.bukkit.command.elements.expressions.ExprCommand | 2 | missing |  |  |  |  |
| command-block-command | ch.njol.skript.expressions.ExprCommandBlockCommand | 2 | missing |  |  |  |  |
| command-executor | org.skriptlang.skript.bukkit.command.elements.expressions.ExprCommandExecutor | 1 | missing |  |  |  |  |
| command-info | org.skriptlang.skript.bukkit.command.elements.expressions.ExprCommandInfo | 16 | missing |  |  |  |  |
| command-input | org.skriptlang.skript.bukkit.command.elements.expressions.ExprCommandInput | 3 | missing |  |  |  |  |
| command-sender | org.skriptlang.skript.bukkit.command.elements.expressions.ExprCommandSender | 1 | missing |  |  |  |  |
| command-suggestions | org.skriptlang.skript.bukkit.command.elements.expressions.ExprCommandSuggestions | 2 | missing |  |  |  |  |
| compass-target | ch.njol.skript.expressions.ExprCompassTarget | 2 | missing |  |  |  |  |
| config | ch.njol.skript.expressions.ExprConfig | 1 | missing |  |  |  |  |
| consumed-item | ch.njol.skript.expressions.ExprConsumedItem | 1 | missing |  |  |  |  |
| created-damage-source | org.skriptlang.skript.bukkit.damagesource.elements.expressions.ExprCreatedDamageSource | 1 | missing |  |  |  |  |
| current-input-keys | org.skriptlang.skript.bukkit.input.elements.expressions.ExprCurrentInputKeys | 2 | missing |  |  |  |  |
| cursor-slot | ch.njol.skript.expressions.ExprCursorSlot | 2 | missing |  |  |  |  |
| custom-model-data | ch.njol.skript.expressions.ExprCustomModelData | 6 | partial | customModelDataOf |  |  | floats/flags/strings/colors sub-data and complete-data forms cannot be written |
| damage | ch.njol.skript.expressions.ExprDamage | 1 | verified | damageAmount | gameplay | gameplay.behavior.ts:`expectHealth(plain, 20 - amt * 2 - 1.5, 20 - amt * 2 + 0.01, "PlainBot` |  |
| damage-cause | ch.njol.skript.expressions.ExprDamageCause | 1 | verified | damageCause | blockchanges, events2, gameplay, state | events2.behavior.ts:`await waitNew(bot, m, "player victim (fall)", 10_000);` |  |
| damage-location | org.skriptlang.skript.bukkit.damagesource.elements.expressions.ExprDamageLocation | 2 | missing |  |  |  |  |
| damage-type | org.skriptlang.skript.bukkit.damagesource.elements.expressions.ExprDamageType | 2 | missing |  |  |  |  |
| damaged-item | ch.njol.skript.expressions.ExprDamagedItem | 2 | missing |  |  |  |  |
| date-ago-later | ch.njol.skript.expressions.ExprDateAgoLater | 2 | missing |  |  |  |  |
| death-message | org.skriptlang.skript.bukkit.entity.elements.expressions.ExprDeathMessage | 1 | missing |  |  |  |  |
| debug-info | ch.njol.skript.expressions.ExprDebugInfo | 2 | missing |  |  |  |  |
| default-value | ch.njol.skript.expressions.ExprDefaultValue | 1 | executed |  | orelse, table |  |  |
| dequeued-queue | ch.njol.skript.expressions.ExprDequeuedQueue | 2 | missing |  |  |  |  |
| difference | ch.njol.skript.expressions.ExprDifference | 1 | verified | differenceBetween | time | time.behavior.ts:`"TIME diffself=[0 seconds]",` |  |
| difficulty | ch.njol.skript.expressions.ExprDifficulty | 2 | missing |  |  |  |  |
| direct-entity | org.skriptlang.skript.bukkit.damagesource.elements.expressions.ExprDirectEntity | 2 | missing |  |  |  |  |
| direction | ch.njol.skript.expressions.ExprDirection | 5 | missing |  |  |  |  |
| display-billboard | org.skriptlang.skript.bukkit.entity.displays.elements.expressions.ExprDisplayBillboard | 2 | executed | setDisplay | displays |  |  |
| display-brightness | org.skriptlang.skript.bukkit.entity.displays.elements.expressions.ExprDisplayBrightness | 2 | executed | setDisplay | displays |  |  |
| display-glow-override | org.skriptlang.skript.bukkit.entity.displays.elements.expressions.ExprDisplayGlowOverride | 2 | executed | setDisplay | interactions |  |  |
| display-height-width | org.skriptlang.skript.bukkit.entity.displays.elements.expressions.ExprDisplayHeightWidth | 2 | missing |  |  |  |  |
| display-interpolation | org.skriptlang.skript.bukkit.entity.displays.elements.expressions.ExprDisplayInterpolation | 2 | executed | setDisplay | displays |  |  |
| display-shadow | org.skriptlang.skript.bukkit.entity.displays.elements.expressions.ExprDisplayShadow | 2 | executed | setDisplay | displays |  |  |
| display-teleport-duration | org.skriptlang.skript.bukkit.entity.displays.elements.expressions.ExprDisplayTeleportDuration | 2 | executed | setDisplay | displays |  |  |
| display-transformation-rotation | org.skriptlang.skript.bukkit.entity.displays.elements.expressions.ExprDisplayTransformationRotation | 2 | executed | setDisplay | displays |  |  |
| display-transformation-scale-translation | org.skriptlang.skript.bukkit.entity.displays.elements.expressions.ExprDisplayTransformationScaleTranslation | 2 | executed | setDisplay | displays |  |  |
| display-view-range | org.skriptlang.skript.bukkit.entity.displays.elements.expressions.ExprDisplayViewRange | 2 | executed | setDisplay | displays |  |  |
| distance | ch.njol.skript.expressions.ExprDistance | 1 | verified | distanceBetween | mobcontrol | mobcontrol.behavior.ts:`["mcdistance: near", "mcdistance: none to nothing", "mcdistance: 3 8 7 4"],` |  |
| domestication | ch.njol.skript.expressions.ExprDomestication | 2 | missing |  |  |  |  |
| drops | ch.njol.skript.expressions.ExprDrops | 1 | missing |  |  |  |  |
| drops-of-block | ch.njol.skript.expressions.ExprDropsOfBlock | 2 | missing |  |  |  |  |
| duplicate-cooldown | ch.njol.skript.expressions.ExprDuplicateCooldown | 2 | missing |  |  |  |  |
| durability | ch.njol.skript.expressions.ExprDurability | 2 | missing |  |  |  |  |
| dusted-stage | ch.njol.skript.expressions.ExprDustedStage | 2 | missing |  |  |  |  |
| egg | ch.njol.skript.expressions.ExprEgg | 1 | missing |  |  |  |  |
| element | ch.njol.skript.expressions.ExprElement | 6 | executed |  | displays, interactions |  |  |
| enchant-item | org.skriptlang.skript.bukkit.enchantments.elements.expressions.ExprEnchantItem | 1 | missing |  |  |  |  |
| enchanting-exp-cost | org.skriptlang.skript.bukkit.enchantments.elements.expressions.ExprEnchantingExpCost | 1 | missing |  |  |  |  |
| enchantment-bonus | org.skriptlang.skript.bukkit.enchantments.elements.expressions.ExprEnchantmentBonus | 1 | missing |  |  |  |  |
| enchantment-hint | org.skriptlang.skript.bukkit.enchantments.elements.expressions.ExprEnchantmentHint | 1 | missing |  |  |  |  |
| enchantment-level | org.skriptlang.skript.bukkit.enchantments.elements.expressions.ExprEnchantmentLevel | 4 | verified | enchantmentLevelOf | gui2 | gui2.behavior.ts:`await waitNew(bot, mark, "lvl=5 list=sharpness 5 fire=");` |  |
| enchantment-offer | org.skriptlang.skript.bukkit.enchantments.elements.expressions.ExprEnchantmentOffer | 3 | missing |  |  |  |  |
| enchantment-offer-cost | org.skriptlang.skript.bukkit.enchantments.elements.expressions.ExprEnchantmentOfferCost | 2 | missing |  |  |  |  |
| enchantments | org.skriptlang.skript.bukkit.enchantments.elements.expressions.ExprEnchantments | 2 | verified | enchantmentsOf | gui2 | gui2.behavior.ts:`await waitNew(bot, mark, "lvl=5 list=sharpness 5 fire=");` |  |
| ender-chest | ch.njol.skript.expressions.ExprEnderChest | 2 | verified | enderChestOf | enderchest, handletexts | enderchest.behavior.ts:`"diamonds in the chest: 10 \| in it: 5 diamond \| in it: 1 coal \| in it:` |  |
| entities | ch.njol.skript.expressions.ExprEntities | 6 | partial | loopPlayers/displaysTagged |  |  | radius, world and type selections cannot be written (all players and tagged entities only) |
| entity | ch.njol.skript.expressions.ExprEntity | 1 | verified | player | blockchanges, boolcond, bossbar, chatlog, clicks, commands, comparisons, consolecmd, consolehold, conversions, cooldown, customitems, display, displays, enderchest, entity, events2, events3, events4, facing, fishing, fishing2, fontui, functions, gameplay, giveoverflow, gui, gui2, handletexts, interactions, inventory, isset, itemedges, kit, lists, loadorder1, logic, math, memoryvar, mobcontrol, move, music, numbercompare, online, onload, orelse, parsenumber, quest, random, sorted, stale, state, table, terrain, text, textedges, texttags, time, timespan, uuidof, varhandles, varindex, varrestart, welcome, whilelogic, world, worldborder | welcome.behavior.ts:`await bot.waitForMessage(/ようこそ SkriptBot さん、初めての参加です！/);` |  |
| entity-attribute | ch.njol.skript.expressions.ExprEntityAttribute | 2 | verified | attributeOf | entity | entity.behavior.ts:`entcheck: helmet=iron helmet chest=iron chestplate hand=iron sword off=0 airs boots=0 airs name=Boss Zombie dmg=5 armor=2 maxhp=20` |  |
| entity-item-use-time | ch.njol.skript.expressions.ExprEntityItemUseTime | 2 | missing |  |  |  |  |
| entity-owner | ch.njol.skript.expressions.ExprEntityOwner | 2 | missing |  |  |  |  |
| entity-size | ch.njol.skript.expressions.ExprEntitySize | 2 | missing |  |  |  |  |
| entity-snapshot | ch.njol.skript.expressions.ExprEntitySnapshot | 2 | missing |  |  |  |  |
| entity-sound | ch.njol.skript.expressions.ExprEntitySound | 16 | missing |  |  |  |  |
| entity-storage-entity-count | ch.njol.skript.expressions.ExprEntityStorageEntityCount | 2 | missing |  |  |  |  |
| equip-comp-camera-overlay | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.expressions.ExprEquipCompCameraOverlay | 2 | missing |  |  |  |  |
| equip-comp-entities | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.expressions.ExprEquipCompEntities | 2 | missing |  |  |  |  |
| equip-comp-equip-sound | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.expressions.ExprEquipCompEquipSound | 2 | missing |  |  |  |  |
| equip-comp-model | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.expressions.ExprEquipCompModel | 2 | missing |  |  |  |  |
| equip-comp-shear-sound | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.expressions.ExprEquipCompShearSound | 2 | missing |  |  |  |  |
| equip-comp-slot | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.expressions.ExprEquipCompSlot | 2 | missing |  |  |  |  |
| equippable-component | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.expressions.ExprEquippableComponent | 2 | missing |  |  |  |  |
| event-expression | ch.njol.skript.expressions.ExprEventExpression | 1 | executed |  | blockchanges, bossbar, clicks, events2, events3, events4, fishing, fishing2, gameplay, gui, gui2 |  |  |
| evt-initiator | ch.njol.skript.expressions.ExprEvtInitiator | 1 | missing |  |  |  |  |
| exact-item | ch.njol.skript.expressions.ExprExactItem | 2 | missing |  |  |  |  |
| except | ch.njol.skript.expressions.ExprExcept | 1 | missing |  |  |  |  |
| exhaustion | ch.njol.skript.expressions.ExprExhaustion | 2 | missing |  |  |  |  |
| experience | ch.njol.skript.expressions.ExprExperience | 1 | missing |  |  |  |  |
| experience-cooldown | ch.njol.skript.expressions.ExprExperienceCooldown | 2 | missing |  |  |  |  |
| experience-cooldown-change-reason | ch.njol.skript.expressions.ExprExperienceCooldownChangeReason | 1 | missing |  |  |  |  |
| exploded-blocks | ch.njol.skript.expressions.ExprExplodedBlocks | 1 | executed | explodedBlocks | blockchanges |  |  |
| explosion-block-yield | ch.njol.skript.expressions.ExprExplosionBlockYield | 2 | missing |  |  |  |  |
| explosion-yield | ch.njol.skript.expressions.ExprExplosionYield | 2 | missing |  |  |  |  |
| explosive-yield | ch.njol.skript.expressions.ExprExplosiveYield | 2 | missing |  |  |  |  |
| eye-location | ch.njol.skript.expressions.ExprEyeLocation | 2 | missing |  |  |  |  |
| facing | ch.njol.skript.expressions.ExprFacing | 2 | missing |  |  |  |  |
| fall-distance | ch.njol.skript.expressions.ExprFallDistance | 2 | verified | fallDistanceOf | facing | facing.behavior.ts:`await expect("fallset 7.3", "fall: as set \| fall: 7.3 \| fall of a stand: 7.3");` |  |
| fertilized-blocks | ch.njol.skript.expressions.ExprFertilizedBlocks | 1 | missing |  |  |  |  |
| filter | ch.njol.skript.expressions.ExprFilter | 2 | executed |  | displays, interactions |  |  |
| final-damage | ch.njol.skript.expressions.ExprFinalDamage | 1 | missing |  |  |  |  |
| fire-ticks | ch.njol.skript.expressions.ExprFireTicks | 2 | missing |  |  |  |  |
| firework-effect | ch.njol.skript.expressions.ExprFireworkEffect | 2 | missing |  |  |  |  |
| first-empty-slot | ch.njol.skript.expressions.ExprFirstEmptySlot | 3 | missing |  |  |  |  |
| fishing-approach-angle | org.skriptlang.skript.bukkit.fishing.elements.expressions.ExprFishingApproachAngle | 1 | executed | fishingApproachAngle | timespan |  |  |
| fishing-bite-time | org.skriptlang.skript.bukkit.fishing.elements.expressions.ExprFishingBiteTime | 1 | executed | fishingBiteTime | timespan |  |  |
| fishing-hook | org.skriptlang.skript.bukkit.fishing.elements.expressions.ExprFishingHook | 1 | verified | fishingHook | events3, fishing, fishing2 | fishing.behavior.ts:`await waitNew(bot, m, "fish cast (hook: fish hook)", 10_000);` |  |
| fishing-hook-entity | org.skriptlang.skript.bukkit.fishing.elements.expressions.ExprFishingHookEntity | 1 | verified | hookedEntity | events3, fishing, fishing2 | fishing2.behavior.ts:`await waitNew(bot, h, "hooked zombie", 6_000);` |  |
| fishing-wait-time | org.skriptlang.skript.bukkit.fishing.elements.expressions.ExprFishingWaitTime | 1 | executed | fishingWaitTime | timespan |  |  |
| flight-mode | ch.njol.skript.expressions.ExprFlightMode | 2 | missing |  |  |  |  |
| food-exhaustion | org.skriptlang.skript.bukkit.damagesource.elements.expressions.ExprFoodExhaustion | 2 | missing |  |  |  |  |
| food-level | ch.njol.skript.expressions.ExprFoodLevel | 2 | verified | foodLevelOf/setFoodLevel | state | state.behavior.ts:`await waitMsg(mark, /hp=6\/10 food=4 sat=2\.5 gm=survival xp=0 lv=0/);` |  |
| format-date | ch.njol.skript.expressions.ExprFormatDate | 2 | missing |  |  |  |  |
| freeze-ticks | ch.njol.skript.expressions.ExprFreezeTicks | 2 | missing |  |  |  |  |
| from-uuid | ch.njol.skript.expressions.ExprFromUUID | 3 | missing |  |  |  |  |
| function | ch.njol.skript.expressions.ExprFunction | 3 | missing |  |  |  |  |
| furnace-event-items | org.skriptlang.skript.bukkit.block.furnace.elements.expressions.ExprFurnaceEventItems | 4 | verified | smeltedItem | smelt | smelt.behavior.ts:`await waitNew(bot.messages, mark, "smelted gold ingot");` |  |
| furnace-slot | org.skriptlang.skript.bukkit.block.furnace.elements.expressions.ExprFurnaceSlot | 6 | missing |  |  |  |  |
| furnace-time | org.skriptlang.skript.bukkit.block.furnace.elements.expressions.ExprFurnaceTime | 6 | missing |  |  |  |  |
| game-effect-with-data | org.skriptlang.skript.bukkit.particles.elements.expressions.ExprGameEffectWithData | 23 | missing |  |  |  |  |
| game-mode | org.skriptlang.skript.bukkit.entity.player.elements.expressions.ExprGameMode | 2 | verified | gameModeOf/setGameMode | state | state.behavior.ts:`await waitFor("creative mode", () => bot.gameMode() === "creative");` |  |
| game-rule | ch.njol.skript.expressions.ExprGameRule | 1 | missing |  |  |  |  |
| gliding-state | ch.njol.skript.expressions.ExprGlidingState | 2 | missing |  |  |  |  |
| glowing | ch.njol.skript.expressions.ExprGlowing | 2 | executed |  | interactions |  |  |
| gravity | ch.njol.skript.expressions.ExprGravity | 2 | missing |  |  |  |  |
| hanging | ch.njol.skript.expressions.ExprHanging | 1 | executed |  | blockchanges |  |  |
| hash | ch.njol.skript.expressions.ExprHash | 1 | missing |  |  |  |  |
| hatching-number | ch.njol.skript.expressions.ExprHatchingNumber | 1 | missing |  |  |  |  |
| hatching-type | ch.njol.skript.expressions.ExprHatchingType | 1 | missing |  |  |  |  |
| heal-amount | ch.njol.skript.expressions.ExprHealAmount | 1 | missing |  |  |  |  |
| heal-reason | ch.njol.skript.expressions.ExprHealReason | 1 | missing |  |  |  |  |
| health | ch.njol.skript.expressions.ExprHealth | 2 | verified | healthOf/setHealth | conversions, mobcontrol, stale, state | state.behavior.ts:`await waitMsg(mark, /hp=6\/10 food=4 sat=2\.5 gm=survival xp=0 lv=0/);` |  |
| hex-code | org.skriptlang.skript.common.elements.expressions.ExprHexCode | 2 | missing |  |  |  |  |
| hidden-players | ch.njol.skript.expressions.ExprHiddenPlayers | 2 | missing |  |  |  |  |
| hostname | ch.njol.skript.expressions.ExprHostname | 1 | missing |  |  |  |  |
| hotbar-button | ch.njol.skript.expressions.ExprHotbarButton | 1 | missing |  |  |  |  |
| hotbar-slot | ch.njol.skript.expressions.ExprHotbarSlot | 2 | missing |  |  |  |  |
| hover-list | ch.njol.skript.expressions.ExprHoverList | 2 | missing |  |  |  |  |
| humidity | ch.njol.skript.expressions.ExprHumidity | 2 | missing |  |  |  |  |
| indices | ch.njol.skript.expressions.ExprIndices | 4 | missing |  |  |  |  |
| indices-of-value | ch.njol.skript.expressions.ExprIndicesOfValue | 3 | missing |  |  |  |  |
| input | ch.njol.skript.expressions.ExprInput | 3 | executed |  | displays, interactions |  |  |
| interaction-dimensions | org.skriptlang.skript.bukkit.entity.interactions.elements.expressions.ExprInteractionDimensions | 2 | verified | setInteraction | interactions | interactions.behavior.ts:`expect("size", [...box.numbers("width"), ...box.numbers("height")], [1` |  |
| inventory | ch.njol.skript.expressions.ExprInventory | 2 | missing |  |  |  |  |
| inventory-action | ch.njol.skript.expressions.ExprInventoryAction | 1 | missing |  |  |  |  |
| inventory-close-reason | ch.njol.skript.expressions.ExprInventoryCloseReason | 1 | missing |  |  |  |  |
| inventory-info | ch.njol.skript.expressions.ExprInventoryInfo | 2 | missing |  |  |  |  |
| inventory-slot | ch.njol.skript.expressions.ExprInventorySlot | 2 | verified | slotItem | conversions, enderchest, gui, gui2, itemedges | gui2.behavior.ts:`await waitNew(bot, mark, "s10=5 stones");` |  |
| inverse | ch.njol.skript.expressions.ExprInverse | 1 | missing |  |  |  |  |
| ip | ch.njol.skript.expressions.ExprIP | 3 | missing |  |  |  |  |
| item | ch.njol.skript.expressions.ExprItem | 1 | missing |  |  |  |  |
| item-amount | ch.njol.skript.expressions.ExprItemAmount | 2 | missing |  |  |  |  |
| item-comp-copy | org.skriptlang.skript.bukkit.itemcomponents.elements.expressions.ExprItemCompCopy | 2 | missing |  |  |  |  |
| item-cooldown | ch.njol.skript.expressions.ExprItemCooldown | 2 | missing |  |  |  |  |
| item-display-transform | org.skriptlang.skript.bukkit.entity.displays.item.elements.expressions.ExprItemDisplayTransform | 2 | executed |  | displays |  |  |
| item-flags | ch.njol.skript.expressions.ExprItemFlags | 2 | missing |  |  |  |  |
| item-model | org.skriptlang.skript.bukkit.item.elements.ExprItemModel | 2 | executed | itemModelOf | customitems |  |  |
| item-of-entity | org.skriptlang.skript.bukkit.misc.elements.expressions.ExprItemOfEntity | 2 | verified | itemOfEntity | displays, events3, fishing, fishing2, itemedges | events3.behavior.ts:`await waitNew(bot, m, "entity dropped egg by chicken", 25_000);` |  |
| item-owner | ch.njol.skript.expressions.ExprItemOwner | 2 | missing |  |  |  |  |
| item-rarity | org.skriptlang.skript.bukkit.item.elements.ExprItemRarity | 2 | missing |  |  |  |  |
| item-thrower | ch.njol.skript.expressions.ExprItemThrower | 2 | missing |  |  |  |  |
| item-with-custom-model-data | ch.njol.skript.expressions.ExprItemWithCustomModelData | 1 | executed |  | customitems |  |  |
| item-with-enchantment-glint | org.skriptlang.skript.bukkit.enchantments.elements.expressions.ExprItemWithEnchantmentGlint | 1 | missing |  |  |  |  |
| item-with-lore | org.skriptlang.skript.bukkit.item.elements.ExprItemWithLore | 1 | executed |  | gui |  |  |
| item-with-model | org.skriptlang.skript.bukkit.item.elements.ExprItemWithModel | 1 | executed |  | customitems |  |  |
| item-with-tooltip | ch.njol.skript.expressions.ExprItemWithTooltip | 1 | missing |  |  |  |  |
| items | ch.njol.skript.expressions.ExprItems | 4 | missing |  |  |  |  |
| items-in | ch.njol.skript.expressions.ExprItemsIn | 2 | executed | itemsIn | enderchest |  |  |
| join-message | org.skriptlang.skript.bukkit.entity.player.elements.expressions.ExprJoinMessage | 1 | missing |  |  |  |  |
| join-split | ch.njol.skript.expressions.ExprJoinSplit | 5 | verified | splitText/joinText | gui, parsenumber, sorted, text, textedges | text.behavior.ts:`await waitNew(bot, mark, "joined=a \| b \|  \| c");` |  |
| key-of-boss-bar | org.skriptlang.skript.bukkit.bossbar.elements.expressions.ExprKeyOfBossBar | 2 | verified | bossBarKeyOf | bossbar | bossbar.behavior.ts:`"BB5 key=sktest:main",` |  |
| keyed | ch.njol.skript.expressions.ExprKeyed | 1 | missing |  |  |  |  |
| kick-message | org.skriptlang.skript.bukkit.entity.player.elements.expressions.ExprKickMessage | 1 | missing |  |  |  |  |
| language | ch.njol.skript.expressions.ExprLanguage | 2 | missing |  |  |  |  |
| last-attacker | ch.njol.skript.expressions.ExprLastAttacker | 2 | missing |  |  |  |  |
| last-damage | ch.njol.skript.expressions.ExprLastDamage | 2 | missing |  |  |  |  |
| last-damage-cause | ch.njol.skript.expressions.ExprLastDamageCause | 2 | missing |  |  |  |  |
| last-death-location | ch.njol.skript.expressions.ExprLastDeathLocation | 2 | missing |  |  |  |  |
| last-interaction-date | org.skriptlang.skript.bukkit.entity.interactions.elements.expressions.ExprLastInteractionDate | 1 | missing |  |  |  |  |
| last-interaction-player | org.skriptlang.skript.bukkit.entity.interactions.elements.expressions.ExprLastInteractionPlayer | 2 | missing |  |  |  |  |
| last-loaded-server-icon | ch.njol.skript.expressions.ExprLastLoadedServerIcon | 1 | missing |  |  |  |  |
| last-login-time | ch.njol.skript.expressions.ExprLastLoginTime | 2 | missing |  |  |  |  |
| last-resource-pack-response | ch.njol.skript.expressions.ExprLastResourcePackResponse | 2 | missing |  |  |  |  |
| last-spawned-entity | ch.njol.skript.expressions.ExprLastSpawnedEntity | 4 | verified | lastSpawnedEntity | comparisons, conversions, displays, entity, entitytypes, facing, interactions, mobcontrol, stale, state, varrestart | entity.behavior.ts:`await bot.waitForMessage("entcheck: tag=boss");` |  |
| leash-holder | ch.njol.skript.expressions.ExprLeashHolder | 2 | missing |  |  |  |  |
| length | ch.njol.skript.expressions.ExprLength | 2 | verified | textLength | conversions, rawtexts, text | text.behavior.ts:`await waitNew(bot, mark, "len: 5");` |  |
| level | ch.njol.skript.expressions.ExprLevel | 2 | verified | levelOf | state | state.behavior.ts:`await waitMsg(mark, /hp=6\/10 food=4 sat=2\.5 gm=survival xp=0 lv=0/);` |  |
| level-progress | ch.njol.skript.expressions.ExprLevelProgress | 2 | missing |  |  |  |  |
| light-level | ch.njol.skript.expressions.ExprLightLevel | 1 | missing |  |  |  |  |
| lit-at | ch.njol.skript.literals.LitAt | 1 | missing |  |  |  |  |
| lit-console | ch.njol.skript.literals.LitConsole | 1 | executed |  | consolecmd, consolehold, mobcontrol |  |  |
| lit-double-max-value | ch.njol.skript.literals.LitDoubleMaxValue | 1 | missing |  |  |  |  |
| lit-double-min-value | ch.njol.skript.literals.LitDoubleMinValue | 1 | missing |  |  |  |  |
| lit-eternity | ch.njol.skript.literals.LitEternity | 3 | missing |  |  |  |  |
| lit-float-max-value | ch.njol.skript.literals.LitFloatMaxValue | 1 | missing |  |  |  |  |
| lit-float-min-value | ch.njol.skript.literals.LitFloatMinValue | 1 | missing |  |  |  |  |
| lit-infinity | ch.njol.skript.literals.LitInfinity | 4 | missing |  |  |  |  |
| lit-int-max-value | ch.njol.skript.literals.LitIntMaxValue | 1 | missing |  |  |  |  |
| lit-int-min-value | ch.njol.skript.literals.LitIntMinValue | 1 | missing |  |  |  |  |
| lit-long-max-value | ch.njol.skript.literals.LitLongMaxValue | 1 | missing |  |  |  |  |
| lit-long-min-value | ch.njol.skript.literals.LitLongMinValue | 1 | missing |  |  |  |  |
| lit-na-n | ch.njol.skript.literals.LitNaN | 2 | missing |  |  |  |  |
| lit-negative-infinity | ch.njol.skript.literals.LitNegativeInfinity | 2 | missing |  |  |  |  |
| lit-new-line | ch.njol.skript.literals.LitNewLine | 3 | executed |  | displays |  |  |
| lit-pi | ch.njol.skript.literals.LitPi | 1 | missing |  |  |  |  |
| location | ch.njol.skript.expressions.ExprLocation | 2 | missing |  |  |  |  |
| location-at | ch.njol.skript.expressions.ExprLocationAt | 1 | missing |  |  |  |  |
| location-from-vector | ch.njol.skript.expressions.ExprLocationFromVector | 4 | missing |  |  |  |  |
| location-of | ch.njol.skript.expressions.ExprLocationOf | 2 | executed | locationOf | comparisons, facing, music, state, varrestart, world |  |  |
| location-vector-offset | ch.njol.skript.expressions.ExprLocationVectorOffset | 2 | executed |  | conversions, oddplaces, world |  |  |
| loop-iteration | ch.njol.skript.expressions.ExprLoopIteration | 1 | missing |  |  |  |  |
| loop-value | ch.njol.skript.expressions.ExprLoopValue | 3 | verified | loopValue | blockchanges, chatlog, consolehold, displays, enderchest, gui2, lists, loadorder1, music, parsenumber, stale, text, varindex, varrestart | lists.behavior.ts:`await waitNew(bot, mark, "item 1: apple");` |  |
| loot | org.skriptlang.skript.bukkit.loottables.elements.expressions.ExprLoot | 1 | missing |  |  |  |  |
| loot-context | org.skriptlang.skript.bukkit.loottables.elements.expressions.ExprLootContext | 1 | missing |  |  |  |  |
| loot-context-entity | org.skriptlang.skript.bukkit.loottables.elements.expressions.ExprLootContextEntity | 2 | missing |  |  |  |  |
| loot-context-location | org.skriptlang.skript.bukkit.loottables.elements.expressions.ExprLootContextLocation | 2 | missing |  |  |  |  |
| loot-context-looter | org.skriptlang.skript.bukkit.loottables.elements.expressions.ExprLootContextLooter | 2 | missing |  |  |  |  |
| loot-context-luck | org.skriptlang.skript.bukkit.loottables.elements.expressions.ExprLootContextLuck | 2 | missing |  |  |  |  |
| loot-items | org.skriptlang.skript.bukkit.loottables.elements.expressions.ExprLootItems | 2 | missing |  |  |  |  |
| loot-table | org.skriptlang.skript.bukkit.loottables.elements.expressions.ExprLootTable | 2 | missing |  |  |  |  |
| loot-table-from-string | org.skriptlang.skript.bukkit.loottables.elements.expressions.ExprLootTableFromString | 1 | missing |  |  |  |  |
| loot-table-seed | org.skriptlang.skript.bukkit.loottables.elements.expressions.ExprLootTableSeed | 2 | missing |  |  |  |  |
| lore | org.skriptlang.skript.bukkit.item.elements.ExprLore | 6 | partial | loreOf |  |  | single lore line forms cannot be written |
| love-time | org.skriptlang.skript.bukkit.breeding.elements.expressions.ExprLoveTime | 2 | missing |  |  |  |  |
| lowest-highest-solid-block | ch.njol.skript.expressions.ExprLowestHighestSolidBlock | 2 | verified | surfaceY | terrain | terrain.behavior.ts:`await expectRun("trheight 1404 1400", height: ${height}, height above:` |  |
| max-durability | ch.njol.skript.expressions.ExprMaxDurability | 2 | missing |  |  |  |  |
| max-freeze-ticks | ch.njol.skript.expressions.ExprMaxFreezeTicks | 2 | missing |  |  |  |  |
| max-health | ch.njol.skript.expressions.ExprMaxHealth | 2 | verified | maxHealthOf/setMaxHealth | stale, state | state.behavior.ts:`await waitMsg(mark, /hp=6\/10 food=4 sat=2\.5 gm=survival xp=0 lv=0/);` |  |
| max-item-use-time | ch.njol.skript.expressions.ExprMaxItemUseTime | 2 | missing |  |  |  |  |
| max-minecart-speed | ch.njol.skript.expressions.ExprMaxMinecartSpeed | 2 | missing |  |  |  |  |
| max-players | ch.njol.skript.expressions.ExprMaxPlayers | 2 | missing |  |  |  |  |
| max-stack | ch.njol.skript.expressions.ExprMaxStack | 2 | missing |  |  |  |  |
| me | ch.njol.skript.expressions.ExprMe | 2 | missing |  |  |  |  |
| memory | ch.njol.skript.expressions.ExprMemory | 1 | missing |  |  |  |  |
| mending-repair-amount | ch.njol.skript.expressions.ExprMendingRepairAmount | 1 | missing |  |  |  |  |
| metadata | ch.njol.skript.expressions.ExprMetadata | 2 | missing |  |  |  |  |
| middle-of-location | ch.njol.skript.expressions.ExprMiddleOfLocation | 2 | missing |  |  |  |  |
| midpoint | ch.njol.skript.expressions.ExprMidpoint | 1 | missing |  |  |  |  |
| min-max-enchantment-level | org.skriptlang.skript.bukkit.enchantments.elements.expressions.ExprMinMaxEnchantmentLevel | 2 | missing |  |  |  |  |
| minecart-derailed-flying-velocity | ch.njol.skript.expressions.ExprMinecartDerailedFlyingVelocity | 2 | missing |  |  |  |  |
| moon-phase | ch.njol.skript.expressions.ExprMoonPhase | 2 | missing |  |  |  |  |
| motd | org.skriptlang.skript.bukkit.misc.elements.expressions.ExprMOTD | 1 | missing |  |  |  |  |
| named | ch.njol.skript.expressions.ExprNamed | 1 | executed |  | comparisons, customitems, gui, gui2, inventory, itemedges, rawtexts |  |  |
| nearest-entity | ch.njol.skript.expressions.ExprNearestEntity | 2 | missing |  |  |  |  |
| new-banner-pattern | ch.njol.skript.expressions.ExprNewBannerPattern | 1 | missing |  |  |  |  |
| no-damage-ticks | ch.njol.skript.expressions.ExprNoDamageTicks | 2 | missing |  |  |  |  |
| no-damage-time | ch.njol.skript.expressions.ExprNoDamageTime | 2 | verified | setNoDamageTicks | mobcontrol | mobcontrol.behavior.ts:`expect("hits", await ask(bot, "/mchits", /^mchits: /), "mchits: 4.5 4` |  |
| node | ch.njol.skript.expressions.ExprNode | 4 | missing |  |  |  |  |
| now | ch.njol.skript.expressions.ExprNow | 1 | verified | now | itemedges, time | time.behavior.ts:`await waitNew(bot, readyMark, "TIME cd state=ready", 10_000);` |  |
| number-of-characters | ch.njol.skript.expressions.ExprNumberOfCharacters | 3 | missing |  |  |  |  |
| numbers | ch.njol.skript.expressions.ExprNumbers | 1 | executed |  | gui2, lists |  |  |
| offline-players | ch.njol.skript.expressions.ExprOfflinePlayers | 1 | missing |  |  |  |  |
| on-screen-kick-message | org.skriptlang.skript.bukkit.entity.player.elements.expressions.ExprOnScreenKickMessage | 1 | missing |  |  |  |  |
| online-players-count | ch.njol.skript.expressions.ExprOnlinePlayersCount | 2 | missing |  |  |  |  |
| opened-inventory | ch.njol.skript.expressions.ExprOpenedInventory | 2 | executed |  | gui, handletexts, itemedges |  |  |
| ops | ch.njol.skript.expressions.ExprOps | 1 | missing |  |  |  |  |
| panda-gene | ch.njol.skript.expressions.ExprPandaGene | 2 | missing |  |  |  |  |
| parse | ch.njol.skript.expressions.ExprParse | 1 | verified | parseNumber | numbercompare, parsenumber | parsenumber.behavior.ts:`expect("/pnuse 4", await answers("/pnuse 4", "pnuse: done"), [` |  |
| parse-error | ch.njol.skript.expressions.ExprParseError | 1 | missing |  |  |  |  |
| particle-count | org.skriptlang.skript.bukkit.particles.elements.expressions.ExprParticleCount | 2 | missing |  |  |  |  |
| particle-distribution | org.skriptlang.skript.bukkit.particles.elements.expressions.ExprParticleDistribution | 2 | missing |  |  |  |  |
| particle-offset | org.skriptlang.skript.bukkit.particles.elements.expressions.ExprParticleOffset | 2 | missing |  |  |  |  |
| particle-speed | org.skriptlang.skript.bukkit.particles.elements.expressions.ExprParticleSpeed | 2 | missing |  |  |  |  |
| particle-with-data | org.skriptlang.skript.bukkit.particles.elements.expressions.ExprParticleWithData | 18 | missing |  |  |  |  |
| particle-with-offset | org.skriptlang.skript.bukkit.particles.elements.expressions.ExprParticleWithOffset | 3 | missing |  |  |  |  |
| particle-with-speed | org.skriptlang.skript.bukkit.particles.elements.expressions.ExprParticleWithSpeed | 1 | missing |  |  |  |  |
| passenger | ch.njol.skript.expressions.ExprPassenger | 2 | missing |  |  |  |  |
| pathfinding-location | org.skriptlang.skript.bukkit.entity.elements.expressions.ExprPathfindingLocation | 1 | missing |  |  |  |  |
| pathfinding-target | org.skriptlang.skript.bukkit.entity.elements.expressions.ExprPathfindingTarget | 1 | missing |  |  |  |  |
| percent | ch.njol.skript.expressions.ExprPercent | 1 | missing |  |  |  |  |
| permissions | ch.njol.skript.expressions.ExprPermissions | 2 | missing |  |  |  |  |
| persistent-data | org.skriptlang.skript.bukkit.pdc.elements.expressions.ExprPersistentData | 2 | missing |  |  |  |  |
| picked-item | org.skriptlang.skript.bukkit.entity.player.elements.expressions.ExprPickedItem | 1 | missing |  |  |  |  |
| pickup-delay | ch.njol.skript.expressions.ExprPickupDelay | 2 | missing |  |  |  |  |
| ping | ch.njol.skript.expressions.ExprPing | 2 | missing |  |  |  |  |
| plain | ch.njol.skript.expressions.ExprPlain | 1 | missing |  |  |  |  |
| player-chat-completions | ch.njol.skript.expressions.ExprPlayerChatCompletions | 2 | missing |  |  |  |  |
| player-list-header-footer | org.skriptlang.skript.bukkit.entity.player.elements.expressions.ExprPlayerListHeaderFooter | 2 | missing |  |  |  |  |
| player-list-name | org.skriptlang.skript.bukkit.entity.player.elements.expressions.ExprPlayerListName | 2 | missing |  |  |  |  |
| player-list-priority | org.skriptlang.skript.bukkit.entity.player.elements.expressions.ExprPlayerListPriority | 2 | missing |  |  |  |  |
| player-protocol-version | ch.njol.skript.expressions.ExprPlayerProtocolVersion | 2 | missing |  |  |  |  |
| plugins | ch.njol.skript.expressions.ExprPlugins | 1 | missing |  |  |  |  |
| portal | ch.njol.skript.expressions.ExprPortal | 2 | missing |  |  |  |  |
| portal-cooldown | ch.njol.skript.expressions.ExprPortalCooldown | 2 | missing |  |  |  |  |
| potion-amplifier | org.skriptlang.skript.bukkit.potion.elements.expressions.ExprPotionAmplifier | 2 | missing |  |  |  |  |
| potion-duration | org.skriptlang.skript.bukkit.potion.elements.expressions.ExprPotionDuration | 2 | missing |  |  |  |  |
| potion-effect | org.skriptlang.skript.bukkit.potion.elements.expressions.ExprPotionEffect | 2 | missing |  |  |  |  |
| potion-effect-type-category | org.skriptlang.skript.bukkit.potion.elements.expressions.ExprPotionEffectTypeCategory | 2 | missing |  |  |  |  |
| potion-effects | org.skriptlang.skript.bukkit.potion.elements.expressions.ExprPotionEffects | 2 | missing |  |  |  |  |
| projectile-critical-state | ch.njol.skript.expressions.ExprProjectileCriticalState | 2 | missing |  |  |  |  |
| projectile-force | ch.njol.skript.expressions.ExprProjectileForce | 1 | missing |  |  |  |  |
| prop-expr-amount | org.skriptlang.skript.common.properties.elements.expressions.PropExprAmount | 2 | verified | amountOf | conversions, enderchest, gui, itemedges | itemedges.behavior.ts:`["2.5 is 2", "0.9 is 0", "-3 is 0", "set to 2", "an empty list has 0"]` |  |
| prop-expr-custom-name | org.skriptlang.skript.common.properties.elements.expressions.PropExprCustomName | 2 | verified | setCustomName | conversions, entity | entity.behavior.ts:`await bot.waitForMessage(/entstrip: name=Renamed/);` |  |
| prop-expr-name | org.skriptlang.skript.common.properties.elements.expressions.PropExprName | 2 | verified | nameOf | consolehold, conversions, gui, gui2, handletexts, itemedges, rawtexts, stale, varrestart | gui.behavior.ts:`"gem=diamond sword named Gem Blade name=Gem Blade lore=Sharp and brigh` |  |
| prop-expr-number | org.skriptlang.skript.common.properties.elements.expressions.PropExprNumber | 2 | missing |  |  |  |  |
| prop-expr-progress | org.skriptlang.skript.common.properties.elements.expressions.PropExprProgress | 2 | verified | bossBarProgressOf | bossbar, display | display.behavior.ts:`await waitMsg(mark, /boss=Display Boss p=1/);` |  |
| prop-expr-scale | org.skriptlang.skript.common.properties.elements.expressions.PropExprScale | 2 | missing |  |  |  |  |
| prop-expr-size | org.skriptlang.skript.common.properties.elements.expressions.PropExprSize | 2 | executed |  | comparisons, gui2, lists, memoryvar, text, textedges, varindex |  |  |
| prop-expr-style | org.skriptlang.skript.common.properties.elements.expressions.PropExprStyle | 2 | executed |  | bossbar |  |  |
| prop-expr-title | org.skriptlang.skript.common.properties.elements.expressions.PropExprTitle | 2 | verified | bossBarTitleOf | bossbar, display | display.behavior.ts:`await waitMsg(mark, /boss=Display Boss p=1/);` |  |
| prop-expr-value-of | org.skriptlang.skript.common.properties.elements.expressions.PropExprValueOf | 2 | missing |  |  |  |  |
| prop-expr-viewers | org.skriptlang.skript.common.properties.elements.expressions.PropExprViewers | 2 | executed |  | bossbar, display |  |  |
| prop-expr-wxyz | org.skriptlang.skript.common.properties.elements.expressions.PropExprWXYZ | 2 | executed |  | conversions, entity, oddplaces, terrain, world |  |  |
| protocol-version | ch.njol.skript.expressions.ExprProtocolVersion | 1 | missing |  |  |  |  |
| pushed-blocks | ch.njol.skript.expressions.ExprPushedBlocks | 1 | executed |  | blockchanges |  |  |
| quaternion-axis-angle | org.skriptlang.skript.bukkit.misc.elements.expressions.ExprQuaternionAxisAngle | 2 | missing |  |  |  |  |
| queue | ch.njol.skript.expressions.ExprQueue | 1 | missing |  |  |  |  |
| queue-start-end | ch.njol.skript.expressions.ExprQueueStartEnd | 2 | missing |  |  |  |  |
| quit-message | org.skriptlang.skript.bukkit.entity.player.elements.expressions.ExprQuitMessage | 1 | missing |  |  |  |  |
| quit-reason | ch.njol.skript.expressions.ExprQuitReason | 1 | missing |  |  |  |  |
| random | ch.njol.skript.expressions.ExprRandom | 1 | executed |  | conversions |  |  |
| random-character | ch.njol.skript.expressions.ExprRandomCharacter | 1 | missing |  |  |  |  |
| random-number | ch.njol.skript.expressions.ExprRandomNumber | 1 | verified | randomNumber/randomInteger | random, textedges | random.behavior.ts:`await bot.waitForMessage(/^roll: [1-6]$/);` |  |
| random-uuid | ch.njol.skript.expressions.ExprRandomUUID | 1 | missing |  |  |  |  |
| raw-name | ch.njol.skript.expressions.ExprRawName | 1 | missing |  |  |  |  |
| raw-string | org.skriptlang.skript.bukkit.text.elements.expressions.ExprRawString | 1 | missing |  |  |  |  |
| readied-arrow | ch.njol.skript.expressions.ExprReadiedArrow | 1 | missing |  |  |  |  |
| recursive | ch.njol.skript.expressions.ExprRecursive | 1 | missing |  |  |  |  |
| recursive-size | org.skriptlang.skript.common.elements.expressions.ExprRecursiveSize | 1 | missing |  |  |  |  |
| redstone-block-power | ch.njol.skript.expressions.ExprRedstoneBlockPower | 2 | missing |  |  |  |  |
| reduce | ch.njol.skript.expressions.ExprReduce | 2 | missing |  |  |  |  |
| reduced-value | ch.njol.skript.expressions.ExprReducedValue | 3 | missing |  |  |  |  |
| remaining-air | ch.njol.skript.expressions.ExprRemainingAir | 2 | missing |  |  |  |  |
| repeat | ch.njol.skript.expressions.ExprRepeat | 1 | missing |  |  |  |  |
| replace | org.skriptlang.skript.common.elements.expressions.ExprReplace | 2 | missing |  |  |  |  |
| resolved-component | org.skriptlang.skript.bukkit.text.elements.expressions.ExprResolvedComponent | 1 | missing |  |  |  |  |
| resonating-time | ch.njol.skript.expressions.ExprResonatingTime | 2 | missing |  |  |  |  |
| respawn-location | org.skriptlang.skript.bukkit.entity.player.elements.expressions.ExprRespawnLocation | 1 | missing |  |  |  |  |
| respawn-reason | ch.njol.skript.expressions.ExprRespawnReason | 1 | missing |  |  |  |  |
| result | ch.njol.skript.expressions.ExprResult | 1 | missing |  |  |  |  |
| reversed-list | ch.njol.skript.expressions.ExprReversedList | 1 | missing |  |  |  |  |
| ringing-time | ch.njol.skript.expressions.ExprRingingTime | 2 | missing |  |  |  |  |
| rotate | org.skriptlang.skript.bukkit.misc.elements.expressions.ExprRotate | 4 | missing |  |  |  |  |
| round | ch.njol.skript.expressions.ExprRound | 6 | missing |  |  |  |  |
| saturation | ch.njol.skript.expressions.ExprSaturation | 2 | verified | saturationOf/setSaturation | state | state.behavior.ts:`await waitMsg(mark, /hp=6\/10 food=4 sat=2\.5 gm=survival xp=0 lv=0/);` |  |
| scoreboard-tags | ch.njol.skript.expressions.ExprScoreboardTags | 2 | verified | addEntityTag | clicks, conversions, displays, entity, interactions, mobcontrol, stale | entity.behavior.ts:`await bot.waitForMessage("entcheck: tag=boss");` |  |
| script | ch.njol.skript.expressions.ExprScript | 3 | missing |  |  |  |  |
| scripts | ch.njol.skript.expressions.ExprScripts | 3 | missing |  |  |  |  |
| scripts-old | ch.njol.skript.expressions.ExprScriptsOld | 3 | missing |  |  |  |  |
| sea-level | ch.njol.skript.expressions.ExprSeaLevel | 2 | missing |  |  |  |  |
| sea-pickles | ch.njol.skript.expressions.ExprSeaPickles | 2 | missing |  |  |  |  |
| sec-blank-equip-comp | org.skriptlang.skript.bukkit.itemcomponents.equippable.elements.expressions.ExprSecBlankEquipComp | 1 | missing |  |  |  |  |
| sec-create-boss-bar | org.skriptlang.skript.bukkit.bossbar.elements.expressions.ExprSecCreateBossBar | 2 | verified | bossBar | bossbar, display, handletexts | display.behavior.ts:`const added = await bot.waitForBossBarAction(0, 10_000, bossMark);` |  |
| sec-create-loot-context | org.skriptlang.skript.bukkit.loottables.elements.expressions.ExprSecCreateLootContext | 1 | missing |  |  |  |  |
| sec-create-world-border | org.skriptlang.skript.bukkit.worldborder.elements.expressions.ExprSecCreateWorldBorder | 1 | missing |  |  |  |  |
| sec-damage-source | org.skriptlang.skript.bukkit.damagesource.elements.expressions.ExprSecDamageSource | 1 | missing |  |  |  |  |
| sec-potion-effect | org.skriptlang.skript.bukkit.potion.elements.expressions.ExprSecPotionEffect | 5 | missing |  |  |  |  |
| seed | ch.njol.skript.expressions.ExprSeed | 2 | missing |  |  |  |  |
| sent-commands | ch.njol.skript.expressions.ExprSentCommands | 1 | missing |  |  |  |  |
| server-icon | ch.njol.skript.expressions.ExprServerIcon | 1 | missing |  |  |  |  |
| sets | ch.njol.skript.expressions.ExprSets | 1 | missing |  |  |  |  |
| shooter | ch.njol.skript.expressions.ExprShooter | 1 | missing |  |  |  |  |
| shuffled-list | ch.njol.skript.expressions.ExprShuffledList | 1 | missing |  |  |  |  |
| sign-text | org.skriptlang.skript.bukkit.block.sign.elements.expressions.ExprSignText | 3 | missing |  |  |  |  |
| simulation-distance | ch.njol.skript.expressions.ExprSimulationDistance | 2 | missing |  |  |  |  |
| skript-potion-effect | org.skriptlang.skript.bukkit.potion.elements.expressions.ExprSkriptPotionEffect | 1 | missing |  |  |  |  |
| skull | ch.njol.skript.expressions.ExprSkull | 2 | missing |  |  |  |  |
| skull-owner | ch.njol.skript.expressions.ExprSkullOwner | 2 | missing |  |  |  |  |
| skull-texture | org.skriptlang.skript.bukkit.misc.elements.expressions.ExprSkullTexture | 2 | missing |  |  |  |  |
| slot-index | ch.njol.skript.expressions.ExprSlotIndex | 2 | verified | clickedSlotIndex | gui, gui2 | gui.behavior.ts:`await waitNew(bot, mark, "clicked 13 raw 13 item=diamond named Menu Ge` |  |
| sorted-list | ch.njol.skript.expressions.ExprSortedList | 1 | verified | sortedList | numbercompare, sorted | sorted.behavior.ts:`await waitNew(bot, mark, "nums=1, 2 and 3");` |  |
| source-block | ch.njol.skript.expressions.ExprSourceBlock | 1 | missing |  |  |  |  |
| source-location | org.skriptlang.skript.bukkit.damagesource.elements.expressions.ExprSourceLocation | 2 | missing |  |  |  |  |
| spawn | ch.njol.skript.expressions.ExprSpawn | 2 | missing |  |  |  |  |
| spawn-egg-entity | ch.njol.skript.expressions.ExprSpawnEggEntity | 2 | missing |  |  |  |  |
| spawn-reason | ch.njol.skript.expressions.ExprSpawnReason | 1 | missing |  |  |  |  |
| spawner-type | ch.njol.skript.expressions.ExprSpawnerType | 2 | missing |  |  |  |  |
| spectator-target | ch.njol.skript.expressions.ExprSpectatorTarget | 2 | missing |  |  |  |  |
| speed | ch.njol.skript.expressions.ExprSpeed | 2 | missing |  |  |  |  |
| stored-enchantments | org.skriptlang.skript.bukkit.enchantments.elements.expressions.ExprStoredEnchantments | 2 | missing |  |  |  |  |
| string-case | ch.njol.skript.expressions.ExprStringCase | 13 | partial | upperCase/lowerCase |  |  | capitalized, title, camel, pascal, snake and kebab case forms cannot be written |
| string-color | org.skriptlang.skript.bukkit.text.elements.expressions.ExprStringColor | 3 | missing |  |  |  |  |
| subnode-value | ch.njol.skript.expressions.ExprSubnodeValue | 1 | missing |  |  |  |  |
| substring | ch.njol.skript.expressions.ExprSubstring | 4 | verified | substring | rawtexts, text, textedges | text.behavior.ts:`await waitNew(bot, mark, "first=H last=o mid=el");` |  |
| tablisted-players | ch.njol.skript.expressions.ExprTablistedPlayers | 2 | missing |  |  |  |  |
| tag | org.skriptlang.skript.bukkit.tags.elements.expressions.ExprTag | 1 | missing |  |  |  |  |
| tag-contents | org.skriptlang.skript.bukkit.tags.elements.expressions.ExprTagContents | 2 | missing |  |  |  |  |
| tag-key | org.skriptlang.skript.bukkit.tags.elements.expressions.ExprTagKey | 2 | missing |  |  |  |  |
| tags-of | org.skriptlang.skript.bukkit.tags.elements.expressions.ExprTagsOf | 2 | missing |  |  |  |  |
| tags-of-type | org.skriptlang.skript.bukkit.tags.elements.expressions.ExprTagsOfType | 1 | missing |  |  |  |  |
| tamer | ch.njol.skript.expressions.ExprTamer | 1 | missing |  |  |  |  |
| target | ch.njol.skript.expressions.ExprTarget | 2 | executed |  | mobcontrol |  |  |
| targeted-block | ch.njol.skript.expressions.ExprTargetedBlock | 2 | missing |  |  |  |  |
| teleport-cause | ch.njol.skript.expressions.ExprTeleportCause | 1 | missing |  |  |  |  |
| temperature | ch.njol.skript.expressions.ExprTemperature | 2 | missing |  |  |  |  |
| ternary | ch.njol.skript.expressions.ExprTernary | 1 | executed |  | terrain |  |  |
| text-display-alignment | org.skriptlang.skript.bukkit.entity.displays.text.elements.expressions.ExprTextDisplayAlignment | 2 | executed | setDisplay | displays |  |  |
| text-display-line-width | org.skriptlang.skript.bukkit.entity.displays.text.elements.expressions.ExprTextDisplayLineWidth | 2 | executed | setDisplay | displays |  |  |
| text-display-opacity | org.skriptlang.skript.bukkit.entity.displays.text.elements.expressions.ExprTextDisplayOpacity | 2 | executed | setDisplay | displays |  |  |
| text-of | org.skriptlang.skript.bukkit.misc.elements.expressions.ExprTextOf | 2 | executed |  | displays, interactions |  |  |
| time | ch.njol.skript.expressions.ExprTime | 2 | executed |  | world |  |  |
| time-lived | ch.njol.skript.expressions.ExprTimeLived | 2 | missing |  |  |  |  |
| time-played | ch.njol.skript.expressions.ExprTimePlayed | 2 | missing |  |  |  |  |
| time-since | ch.njol.skript.expressions.ExprTimeSince | 2 | missing |  |  |  |  |
| time-state | ch.njol.skript.expressions.ExprTimeState | 4 | missing |  |  |  |  |
| times | ch.njol.skript.expressions.ExprTimes | 4 | executed | times | giveoverflow, lists, mobcontrol, numbercompare, parsenumber, random |  |  |
| timespan-details | ch.njol.skript.expressions.ExprTimespanDetails | 2 | missing |  |  |  |  |
| tool | ch.njol.skript.expressions.ExprTool | 4 | verified | toolOf | conversions, displays, entity, gameplay, itemedges, text | conversions.behavior.ts:`"hands iron sword, shield",` |  |
| total-experience | ch.njol.skript.expressions.ExprTotalExperience | 2 | verified | experienceOf | state | state.behavior.ts:`await waitMsg(mark, /xp=50 lv=4/);` |  |
| tps | ch.njol.skript.expressions.ExprTPS | 4 | missing |  |  |  |  |
| transform | ch.njol.skript.expressions.ExprTransform | 2 | missing |  |  |  |  |
| transform-reason | ch.njol.skript.expressions.ExprTransformReason | 1 | missing |  |  |  |  |
| type-of | ch.njol.skript.expressions.ExprTypeOf | 2 | verified | typeOf | blockchanges, clicks, conversions, displays, enderchest, entitytypes, events2, events3, events4, fishing, fishing2, handletexts, interactions, itemedges, onload, stale, state, world | entitytypes.behavior.ts:`await expectSaid("ettypes", [` |  |
| unbreakable | ch.njol.skript.expressions.ExprUnbreakable | 1 | missing |  |  |  |  |
| unix-date | ch.njol.skript.expressions.ExprUnixDate | 2 | verified | unixTimestamp/dateFromUnix | textedges, time | time.behavior.ts:`"TIME fixedunix=[1700000000]",` |  |
| unix-ticks | ch.njol.skript.expressions.ExprUnixTicks | 2 | executed |  | textedges, time |  |  |
| unknown-command-message | org.skriptlang.skript.bukkit.command.elements.expressions.ExprUnknownCommandMessage | 1 | missing |  |  |  |  |
| unleash-reason | ch.njol.skript.expressions.ExprUnleashReason | 1 | missing |  |  |  |  |
| uuid | ch.njol.skript.expressions.ExprUUID | 2 | verified | uuidOf | conversions, displays, music, quest, uuidof | uuidof.behavior.ts:`await bot.waitForMessage(myuuid=${uuid}, 15_000);` |  |
| value-within | ch.njol.skript.expressions.ExprValueWithin | 1 | executed |  | displays, interactions |  |  |
| vector-angle-between | ch.njol.skript.expressions.ExprVectorAngleBetween | 1 | missing |  |  |  |  |
| vector-between-locations | ch.njol.skript.expressions.ExprVectorBetweenLocations | 1 | missing |  |  |  |  |
| vector-cross-product | ch.njol.skript.expressions.ExprVectorCrossProduct | 1 | missing |  |  |  |  |
| vector-cylindrical | ch.njol.skript.expressions.ExprVectorCylindrical | 1 | missing |  |  |  |  |
| vector-dot-product | ch.njol.skript.expressions.ExprVectorDotProduct | 1 | missing |  |  |  |  |
| vector-from-direction | ch.njol.skript.expressions.ExprVectorFromDirection | 2 | missing |  |  |  |  |
| vector-from-xyz | ch.njol.skript.expressions.ExprVectorFromXYZ | 1 | missing |  |  |  |  |
| vector-from-yaw-and-pitch | ch.njol.skript.expressions.ExprVectorFromYawAndPitch | 2 | missing |  |  |  |  |
| vector-length | ch.njol.skript.expressions.ExprVectorLength | 2 | missing |  |  |  |  |
| vector-normalize | ch.njol.skript.expressions.ExprVectorNormalize | 2 | missing |  |  |  |  |
| vector-of-location | ch.njol.skript.expressions.ExprVectorOfLocation | 2 | missing |  |  |  |  |
| vector-projection | ch.njol.skript.expressions.ExprVectorProjection | 1 | missing |  |  |  |  |
| vector-random | ch.njol.skript.expressions.ExprVectorRandom | 1 | missing |  |  |  |  |
| vector-spherical | ch.njol.skript.expressions.ExprVectorSpherical | 1 | missing |  |  |  |  |
| vector-squared-length | ch.njol.skript.expressions.ExprVectorSquaredLength | 2 | missing |  |  |  |  |
| vehicle | ch.njol.skript.expressions.ExprVehicle | 2 | missing |  |  |  |  |
| velocity | ch.njol.skript.expressions.ExprVelocity | 2 | verified | velocityComponentOf | entity | entity.behavior.ts:`await bot.waitForMessage(/entvel: vx=0 vy=0\.5 vz=0/);` |  |
| version | ch.njol.skript.expressions.ExprVersion | 1 | missing |  |  |  |  |
| version-string | ch.njol.skript.expressions.ExprVersionString | 1 | missing |  |  |  |  |
| view-distance | ch.njol.skript.expressions.ExprViewDistance | 2 | missing |  |  |  |  |
| villager-level | ch.njol.skript.expressions.ExprVillagerLevel | 2 | missing |  |  |  |  |
| villager-profession | ch.njol.skript.expressions.ExprVillagerProfession | 2 | missing |  |  |  |  |
| villager-type | ch.njol.skript.expressions.ExprVillagerType | 2 | missing |  |  |  |  |
| warden-angry-at | ch.njol.skript.expressions.ExprWardenAngryAt | 2 | missing |  |  |  |  |
| warden-entity-anger | ch.njol.skript.expressions.ExprWardenEntityAnger | 2 | missing |  |  |  |  |
| weather | ch.njol.skript.expressions.ExprWeather | 4 | verified | worldWeather | world | world.behavior.ts:`await waitMsg(mark, /weather=clear/);` |  |
| whether | org.skriptlang.skript.common.elements.expressions.ExprWhether | 1 | missing |  |  |  |  |
| whitelist | ch.njol.skript.expressions.ExprWhitelist | 1 | missing |  |  |  |  |
| with-fire-resistance | ch.njol.skript.expressions.ExprWithFireResistance | 2 | missing |  |  |  |  |
| with-item-flags | ch.njol.skript.expressions.ExprWithItemFlags | 3 | missing |  |  |  |  |
| with-yaw-pitch | org.skriptlang.skript.bukkit.misc.elements.expressions.ExprWithYawPitch | 2 | missing |  |  |  |  |
| world | ch.njol.skript.expressions.ExprWorld | 2 | verified | worldOf | conversions, facing, mobcontrol, terrain, varrestart, world | world.behavior.ts:`await waitMsg(mark, /time=6:0[0-9]/);` |  |
| world-border | org.skriptlang.skript.bukkit.worldborder.elements.expressions.ExprWorldBorder | 2 | executed |  | worldborder |  |  |
| world-border-center | org.skriptlang.skript.bukkit.worldborder.elements.expressions.ExprWorldBorderCenter | 2 | verified | borderCenter | worldborder | worldborder.behavior.ts:`"center: x: 10.5, y: 0, z: -20, yaw: 0, pitch: 0 in 'world'",` |  |
| world-border-damage-amount | org.skriptlang.skript.bukkit.worldborder.elements.expressions.ExprWorldBorderDamageAmount | 2 | missing |  |  |  |  |
| world-border-damage-buffer | org.skriptlang.skript.bukkit.worldborder.elements.expressions.ExprWorldBorderDamageBuffer | 2 | missing |  |  |  |  |
| world-border-size | org.skriptlang.skript.bukkit.worldborder.elements.expressions.ExprWorldBorderSize | 2 | verified | borderSize | worldborder | worldborder.behavior.ts:`await expectRun("wbsize -5", "size: 1");` |  |
| world-border-warning-distance | org.skriptlang.skript.bukkit.worldborder.elements.expressions.ExprWorldBorderWarningDistance | 2 | missing |  |  |  |  |
| world-border-warning-time | org.skriptlang.skript.bukkit.worldborder.elements.expressions.ExprWorldBorderWarningTime | 2 | missing |  |  |  |  |
| world-environment | ch.njol.skript.expressions.ExprWorldEnvironment | 2 | missing |  |  |  |  |
| world-from-name | ch.njol.skript.expressions.ExprWorldFromName | 1 | executed | world | conversions, itemedges, terrain, worldborder |  |  |
| worlds | ch.njol.skript.expressions.ExprWorlds | 1 | missing |  |  |  |  |
| x-of | ch.njol.skript.expressions.ExprXOf | 1 | executed | xOf | itemedges, state |  |  |
| yaw-pitch | ch.njol.skript.expressions.ExprYawPitch | 2 | verified | yawOf/pitchOf | displays, facing | facing.behavior.ts:`"facing: yaw 12.3, pitch 30.5 \| facing at: 12.3, 0 \| facing block: 180, -0 \| facing: 12.3"` |  |
## Sections & structures

| Name | Class | Patterns | Status | Builder | Suites | Evidence | Note |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| aliases | ch.njol.skript.structures.StructAliases | 1 | missing |  |  |  |  |
| auto-reload | ch.njol.skript.structures.StructAutoReload | 1 | missing |  |  |  |  |
| command | org.skriptlang.skript.bukkit.command.elements.structures.StructCommand | 1 | partial | command |  |  | argument defaults, permission message and cooldown storage sections cannot be written (defaults and permission message are broken/deprecated in the original) |
| delay | ch.njol.skript.effects.Delay | 1 | verified | wait | consolehold, displays, handletexts, interactions, lists, mobcontrol, music, online, onload, stale, time, timespan, whilelogic, worldborder | lists.behavior.ts:`expectGap(done.at - start.at, 1400, "/delayed wait");` |  |
| event | ch.njol.skript.structures.StructEvent | 1 | executed |  | blockchanges, chatlog, clicks, death, display, displays, entitytypes, events2, events3, events4, fishing, fishing2, functions, gameplay, giveoverflow, gui, gui2, interactions, itemedges, leavesdecay, lists, loadorder1, logic, move, music, onload, parsenumber, priority, quest, rawtexts, smelt, table, timespan, varhandles, welcome, world |  |  |
| example | ch.njol.skript.structures.StructExample | 1 | missing |  |  |  |  |
| function | ch.njol.skript.structures.StructFunction | 1 | verified | defineFn | boolcond, consolehold, conversions, display, entitytypes, functions, gameplay, isset, music, onload, orelse, quest, time, timespan, varhandles, varindex, whilelogic | functions.behavior.ts:`await waitNew(bot, m, "fact=120", 8000);` |  |
| options | ch.njol.skript.structures.StructOptions | 1 | missing |  |  |  |  |
| sec-catch-errors | ch.njol.skript.sections.SecCatchErrors | 1 | missing |  |  |  |  |
| sec-conditional | ch.njol.skript.sections.SecConditional | 9 | verified | ifElse | blockchanges, boolcond, bossbar, chatlog, clicks, comparisons, conversions, displays, enderchest, entity, events3, facing, fishing, fishing2, gameplay, gui, gui2, handletexts, interactions, inventory, isset, itemedges, kit, leavesdecay, lists, loadorder1, logic, mobcontrol, move, numbercompare, online, onload, parsenumber, priority, quest, random, rawtexts, table, terrain, text, textedges, time, timespan, varrestart | logic.behavior.ts:`await bot.waitForMessage("hi, regular player");` |  |
| sec-filter | ch.njol.skript.sections.SecFilter | 1 | missing |  |  |  |  |
| sec-for | ch.njol.skript.sections.SecFor | 3 | missing |  |  |  |  |
| sec-loop | ch.njol.skript.sections.SecLoop | 1 | verified | loopTimes/loopRange/loopList | blockchanges, chatlog, consolehold, displays, enderchest, giveoverflow, gui2, lists, loadorder1, mobcontrol, music, numbercompare, parsenumber, random, stale, text, varindex, varrestart | lists.behavior.ts:`await waitNew(bot, mark, "sum=10");` |  |
| sec-shoot | ch.njol.skript.sections.EffSecShoot | 2 | missing |  |  |  |  |
| sec-spawn | ch.njol.skript.sections.EffSecSpawn | 2 | verified | spawnEntity | comparisons, conversions, displays, entity, entitytypes, facing, interactions, mobcontrol, stale, state, varrestart | state.behavior.ts:`await waitFor("a visible zombie", () => bot.countEntities("zombie") >=` |  |
| sec-suppress-type-hints | org.skriptlang.skript.common.elements.effects.EffSecSuppressTypeHints | 2 | missing |  |  |  |  |
| sec-suppress-warnings | org.skriptlang.skript.common.elements.effects.EffSecSuppressWarnings | 2 | missing |  |  |  |  |
| sec-while | ch.njol.skript.sections.SecWhile | 1 | verified | whileLoop | boolcond, isset, lists, stale, textedges, whilelogic | lists.behavior.ts:`await waitNew(bot, mark, "whilesum=15");` |  |
| using | ch.njol.skript.structures.StructUsing | 1 | missing |  |  |  |  |
| variables | ch.njol.skript.structures.StructVariables | 1 | missing |  |  |  |  |
## Functions

| Name | Class | Patterns | Status | Builder | Suites | Evidence | Note |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| abs | ch.njol.skript.classes.data.DefaultFunctions$4 | 0 | verified | abs | math | math.behavior.ts:`await bot.waitForMessage("math: floor=2, ceil=3, round=3, abs=2.5, sqr` |  |
| acos | ch.njol.skript.classes.data.DefaultFunctions$14 | 0 | missing |  |  |  |  |
| asin | ch.njol.skript.classes.data.DefaultFunctions$13 | 0 | missing |  |  |  |  |
| atan | ch.njol.skript.classes.data.DefaultFunctions$15 | 0 | missing |  |  |  |  |
| atan2 | ch.njol.skript.classes.data.DefaultFunctions$16 | 0 | missing |  |  |  |  |
| axisAngle | ch.njol.skript.classes.data.DefaultFunctions$31 | 0 | verified | setDisplay | displays | displays.behavior.ts:`expect("rotation", sign.numbers("left_rotation"), [0, 0.707, 0, 0.707]` |  |
| calcExperience | ch.njol.skript.classes.data.DefaultFunctions$27 | 0 | missing |  |  |  |  |
| ceil | ch.njol.skript.classes.data.DefaultFunctions$2 | 0 | verified | ceil | math | math.behavior.ts:`await bot.waitForMessage("math: floor=2, ceil=3, round=3, abs=2.5, sqr` |  |
| ceiling | ch.njol.skript.classes.data.DefaultFunctions$3 | 0 | missing |  |  |  |  |
| clamp | ch.njol.skript.classes.data.DefaultFunctions$22 | 0 | missing |  |  |  |  |
| combinations | ch.njol.skript.classes.data.DefaultFunctions$39 | 0 | missing |  |  |  |  |
| concat | org.skriptlang.skript.common.function.DefaultFunctionImpl | 0 | verified | biomeOf | terrain | terrain.behavior.ts:`await expectRun("trbiome", "biome: desert", "biome at the block: deser` |  |
| cos | ch.njol.skript.classes.data.DefaultFunctions$11 | 0 | missing |  |  |  |  |
| date | ch.njol.skript.classes.data.DefaultFunctions$26 | 0 | missing |  |  |  |  |
| entity | org.skriptlang.skript.common.function.DefaultFunctionImpl | 0 | missing |  |  |  |  |
| exp | ch.njol.skript.classes.data.DefaultFunctions$6 | 0 | missing |  |  |  |  |
| factorial | ch.njol.skript.classes.data.DefaultFunctions$36 | 0 | missing |  |  |  |  |
| floor | org.skriptlang.skript.common.function.DefaultFunctionImpl | 0 | verified | floor | math | math.behavior.ts:`await bot.waitForMessage("math: floor=2, ceil=3, round=3, abs=2.5, sqr` |  |
| formatNumber | ch.njol.skript.classes.data.DefaultFunctions$32 | 0 | missing |  |  |  |  |
| fromBase | org.skriptlang.skript.common.function.DefaultFunctionImpl | 0 | missing |  |  |  |  |
| isNaN | ch.njol.skript.classes.data.DefaultFunctions$29 | 0 | missing |  |  |  |  |
| ln | ch.njol.skript.classes.data.DefaultFunctions$7 | 0 | missing |  |  |  |  |
| location | org.skriptlang.skript.common.function.DefaultFunctionImpl | 0 | verified | location | facing, itemedges, mobcontrol, oddplaces, terrain, worldborder | terrain.behavior.ts:`await expectRun("trtop", "top: -49");` |  |
| log | ch.njol.skript.classes.data.DefaultFunctions$8 | 0 | missing |  |  |  |  |
| max | ch.njol.skript.classes.data.DefaultFunctions$19 | 0 | verified | max | math, textedges | math.behavior.ts:`await bot.waitForMessage("minmax: min=3, max=10, missmin=7");` |  |
| mean | ch.njol.skript.classes.data.DefaultFunctions$34 | 0 | missing |  |  |  |  |
| median | ch.njol.skript.classes.data.DefaultFunctions$35 | 0 | missing |  |  |  |  |
| min | ch.njol.skript.classes.data.DefaultFunctions$20 | 0 | verified | min | math, textedges | math.behavior.ts:`await bot.waitForMessage("minmax: min=3, max=10, missmin=7");` |  |
| mod | ch.njol.skript.classes.data.DefaultFunctions$5 | 0 | verified | remainder | logic | logic.behavior.ts:`await bot.waitForMessage("calc: double=14, half=3.5, mod3=1");` |  |
| offlineplayer | ch.njol.skript.classes.data.DefaultFunctions$28 | 0 | missing |  |  |  |  |
| permutations | ch.njol.skript.classes.data.DefaultFunctions$38 | 0 | missing |  |  |  |  |
| player | org.skriptlang.skript.common.function.DefaultFunctionImpl | 0 | missing |  |  |  |  |
| product | ch.njol.skript.classes.data.DefaultFunctions$18 | 0 | missing |  |  |  |  |
| quaternion | ch.njol.skript.classes.data.DefaultFunctions$30 | 0 | missing |  |  |  |  |
| rgb | org.skriptlang.skript.common.function.DefaultFunctionImpl | 0 | verified | setDisplay | displays, interactions | displays.behavior.ts:`expect("background", sign.numbers("background"), [0x280a141e]);` |  |
| root | ch.njol.skript.classes.data.DefaultFunctions$37 | 0 | missing |  |  |  |  |
| round | ch.njol.skript.classes.data.DefaultFunctions$1 | 0 | verified | round | math, textedges | math.behavior.ts:`await bot.waitForMessage("math: floor=2, ceil=3, round=3, abs=2.5, sqr` |  |
| sin | ch.njol.skript.classes.data.DefaultFunctions$10 | 0 | missing |  |  |  |  |
| sqrt | ch.njol.skript.classes.data.DefaultFunctions$9 | 0 | verified | sqrt | math, varrestart | math.behavior.ts:`await bot.waitForMessage("math: floor=2, ceil=3, round=3, abs=2.5, sqr` |  |
| sum | ch.njol.skript.classes.data.DefaultFunctions$17 | 0 | missing |  |  |  |  |
| tan | ch.njol.skript.classes.data.DefaultFunctions$12 | 0 | missing |  |  |  |  |
| toBase | org.skriptlang.skript.common.function.DefaultFunctionImpl | 0 | missing |  |  |  |  |
| uuid | ch.njol.skript.classes.data.DefaultFunctions$33 | 0 | missing |  |  |  |  |
| vector | org.skriptlang.skript.common.function.DefaultFunctionImpl | 0 | verified | setDisplay | conversions, displays, entity, oddplaces, world | displays.behavior.ts:`expect("scale", sign.numbers("scale"), [1, 2, 3]);` |  |
| world | ch.njol.skript.classes.data.DefaultFunctions$25 | 0 | missing |  |  |  |  |
## Types

| Name | Class | Patterns | Status | Builder | Suites | Evidence | Note |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| attributetype | org.bukkit.attribute.Attribute | 0 | verified | attributeOf | entity | entity.behavior.ts:`entcheck: helmet=iron helmet chest=iron chestplate hand=iron sword off=0 airs boots=0 airs name=Boss Zombie dmg=5 armor=2 maxhp=20` |  |
| audience | net.kyori.adventure.audience.Audience | 0 | executed |  | conversions, stale, varrestart |  |  |
| bannerpattern | org.bukkit.block.banner.Pattern | 0 | missing |  |  |  |  |
| bannerpatterntype | org.bukkit.block.banner.PatternType | 0 | missing |  |  |  |  |
| billboard | org.bukkit.entity.Display$Billboard | 0 | verified | setDisplay | displays | displays.behavior.ts:`expect("billboard", sign.raw("billboard"), '"center"');` |  |
| biome | org.bukkit.block.Biome | 0 | verified | biomeOf | terrain | terrain.behavior.ts:`await expectRun("trbiome", "biome: desert", "biome at the block: deser` |  |
| block | org.bukkit.block.Block | 0 | verified | blockAt | blockchanges, clicks, comparisons, conversions, events2, facing, gameplay, itemedges, leavesdecay, oddplaces, onload, smelt, terrain, varrestart, world | gameplay.behavior.ts:`expectBlock(bot, bx, by - 1, bz, null);` |  |
| blockdata | org.bukkit.block.data.BlockData | 0 | executed |  | displays |  |  |
| boolean | java.lang.Boolean | 0 | verified | bool | boolcond, commands, conversions, entity, interactions, itemedges, mobcontrol, move, onload, orelse, stale, table, textedges, timespan, varrestart, welcome, whilelogic | boolcond.behavior.ts:`await waitNew(bot, m, "boolcond: var-true");` |  |
| bossbar | org.bukkit.boss.BossBar | 0 | verified | bossBar | bossbar, display, handletexts | display.behavior.ts:`const added = await bot.waitForBossBarAction(0, 10_000, bossMark);` |  |
| bossbarstyle | org.bukkit.boss.BarStyle | 0 | verified | setBossBarStyle | bossbar | bossbar.behavior.ts:`"BB3 style=6 segments",` |  |
| bukkitparticle | org.bukkit.Particle | 0 | missing |  |  |  |  |
| byte | java.lang.Byte | 0 | missing |  |  |  |  |
| cachedservericon | org.bukkit.util.CachedServerIcon | 0 | missing |  |  |  |  |
| cattype | org.bukkit.entity.Cat$Type | 0 | executed |  | display |  |  |
| chickenvariant | org.bukkit.entity.Chicken$Variant | 0 | missing |  |  |  |  |
| chunk | org.bukkit.Chunk | 0 | missing |  |  |  |  |
| classinfo | ch.njol.skript.classes.ClassInfo | 0 | missing |  |  |  |  |
| clicktype | org.bukkit.event.inventory.ClickType | 0 | verified | clickedClickType | gui2 | gui2.behavior.ts:`await waitNew(bot, mark, "ct=left mouse button");` |  |
| color | ch.njol.skript.util.Color | 0 | executed |  | display, displays, interactions |  |  |
| commandsender | org.bukkit.command.CommandSender | 0 | missing |  |  |  |  |
| config | ch.njol.skript.config.Config | 0 | missing |  |  |  |  |
| containing | ch.njol.skript.lang.util.common.AnyContains | 0 | missing |  |  |  |  |
| convergingparticle | org.skriptlang.skript.bukkit.particles.particleeffects.ConvergingEffect | 0 | missing |  |  |  |  |
| cowvariant | org.bukkit.entity.Cow$Variant | 0 | missing |  |  |  |  |
| damagecause | org.bukkit.event.entity.EntityDamageEvent$DamageCause | 0 | verified | damageCause | blockchanges, events2, gameplay, state | events2.behavior.ts:`await waitNew(bot, m, "player victim (fall)", 10_000);` |  |
| damagesource | org.bukkit.damage.DamageSource | 0 | missing |  |  |  |  |
| damagetype | org.bukkit.damage.DamageType | 0 | executed |  | blockchanges, clicks |  |  |
| date | ch.njol.skript.util.Date | 0 | verified | now | itemedges, textedges, time | time.behavior.ts:`"TIME fixedunix=[1700000000]",` |  |
| difficulty | org.bukkit.Difficulty | 0 | missing |  |  |  |  |
| direction | ch.njol.skript.util.Direction | 0 | missing |  |  |  |  |
| directionalparticle | org.skriptlang.skript.bukkit.particles.particleeffects.DirectionalEffect | 0 | missing |  |  |  |  |
| display | org.bukkit.entity.Display | 0 | executed |  | displays, interactions |  |  |
| double | java.lang.Double | 0 | executed |  | bossbar, comparisons, conversions, display, displays, entity, facing, gui2, interactions, itemedges, lists, math, mobcontrol, music, numbercompare, oddplaces, random, state, terrain, textedges, time, varrestart, worldborder |  |  |
| enchantment | org.bukkit.enchantments.Enchantment | 0 | verified | enchantmentsOf | gui2 | gui2.behavior.ts:`await waitNew(bot, mark, "lvl=5 list=sharpness 5 fire=");` |  |
| enchantmentoffer | org.bukkit.enchantments.EnchantmentOffer | 0 | missing |  |  |  |  |
| enchantmenttype | ch.njol.skript.util.EnchantmentType | 0 | executed |  | gui2 |  |  |
| entity | org.bukkit.entity.Entity | 0 | verified | lastSpawnedEntity | blockchanges, clicks, comparisons, conversions, death, displays, entity, entitytypes, events2, events3, facing, fishing, fishing2, gameplay, interactions, mobcontrol, priority, quest, stale, state, varrestart | entity.behavior.ts:`await bot.waitForMessage("entcheck: tag=boss");` |  |
| entitydata | org.skriptlang.skript.bukkit.entity.EntityData | 0 | executed |  | itemedges |  |  |
| entityeffect | org.bukkit.EntityEffect | 0 | missing |  |  |  |  |
| entitysnapshot | org.bukkit.entity.EntitySnapshot | 0 | missing |  |  |  |  |
| entitytype | org.skriptlang.skript.bukkit.entity.EntityType | 0 | verified | typeOf | comparisons, conversions, displays, entity, entitytypes, facing, interactions, mobcontrol, stale, state, varrestart | entitytypes.behavior.ts:`await expectSaid("ettypes", [` |  |
| environment | org.bukkit.World$Environment | 0 | missing |  |  |  |  |
| equipmentslot | org.bukkit.inventory.EquipmentSlot | 0 | verified | setEquipment | entity | entity.behavior.ts:`entcheck: helmet=iron helmet chest=iron chestplate hand=iron sword off=0 airs boots=0 airs name=Boss Zombie dmg=5 armor=2 maxhp=20` |  |
| equippablecomponent | org.skriptlang.skript.bukkit.itemcomponents.equippable.EquippableWrapper | 0 | missing |  |  |  |  |
| executable | org.skriptlang.skript.util.Executable | 0 | missing |  |  |  |  |
| experience | ch.njol.skript.util.Experience | 0 | missing |  |  |  |  |
| experiencecooldownchangereason | org.bukkit.event.player.PlayerExpCooldownChangeEvent$ChangeReason | 0 | missing |  |  |  |  |
| fireworkeffect | org.bukkit.FireworkEffect | 0 | missing |  |  |  |  |
| fireworktype | org.bukkit.FireworkEffect$Type | 0 | missing |  |  |  |  |
| fishingstate | org.bukkit.event.player.PlayerFishEvent$State | 0 | verified | eventFishingState | events3, fishing, fishing2 | fishing.behavior.ts:`await waitNew(bot, m, "fish state fishing line cast", 10_000);` |  |
| float | java.lang.Float | 0 | executed |  | displays, facing, timespan |  |  |
| frogvariant | org.bukkit.entity.Frog$Variant | 0 | missing |  |  |  |  |
| function | ch.njol.skript.lang.function.DynamicFunctionReference | 0 | missing |  |  |  |  |
| gameeffect | org.skriptlang.skript.bukkit.particles.GameEffect | 0 | missing |  |  |  |  |
| gamemode | org.bukkit.GameMode | 0 | verified | gameModeOf | state | state.behavior.ts:`await waitFor("creative mode", () => bot.gameMode() === "creative");` |  |
| gamerule | org.bukkit.GameRule | 0 | missing |  |  |  |  |
| gamerulevalue | ch.njol.skript.util.GameruleValue | 0 | missing |  |  |  |  |
| gene | org.bukkit.entity.Panda$Gene | 0 | missing |  |  |  |  |
| healreason | org.bukkit.event.entity.EntityRegainHealthEvent$RegainReason | 0 | executed |  | entitytypes |  |  |
| inputkey | org.skriptlang.skript.bukkit.input.InputKey | 0 | missing |  |  |  |  |
| integer | java.lang.Integer | 0 | executed |  | customitems, displays, facing, interactions, itemedges, math, mobcontrol, oddplaces, state, terrain, worldborder |  |  |
| inventory | org.bukkit.inventory.Inventory | 0 | verified | eventInventory | conversions, enderchest, events4, fontui, gui, gui2, handletexts, itemedges | gui.behavior.ts:`await waitNew(bot, mark, "clicked 13 raw 13 item=diamond named Menu Ge` |  |
| inventoryaction | org.bukkit.event.inventory.InventoryAction | 0 | missing |  |  |  |  |
| inventoryclosereason | org.bukkit.event.inventory.InventoryCloseEvent$Reason | 0 | executed |  | events2 |  |  |
| inventoryholder | org.bukkit.inventory.InventoryHolder | 0 | missing |  |  |  |  |
| inventorytype | org.bukkit.event.inventory.InventoryType | 0 | executed |  | handletexts |  |  |
| itemcomponent | org.skriptlang.skript.bukkit.itemcomponents.ComponentWrapper | 0 | missing |  |  |  |  |
| itemdisplaytransform | org.bukkit.entity.ItemDisplay$ItemDisplayTransform | 0 | verified | setDisplay | displays | displays.behavior.ts:`expect("item transform", sword.raw("item_display"), '"gui"');` |  |
| itementity | org.bukkit.entity.Item | 0 | executed |  | events3, fishing, fishing2, itemedges |  |  |
| itemflag | org.bukkit.inventory.ItemFlag | 0 | missing |  |  |  |  |
| itemrarity | org.bukkit.inventory.ItemRarity | 0 | missing |  |  |  |  |
| itemstack | org.bukkit.inventory.ItemStack | 0 | verified | item | blockchanges, clicks, commands, events2, events3, events4, fishing, fishing2, gameplay, gui, gui2, itemedges, smelt | gui.behavior.ts:`await bot.expectInventoryItem("diamond_sword");` |  |
| itemtype | ch.njol.skript.aliases.ItemType | 0 | verified | item | blockchanges, clicks, comparisons, consolehold, conversions, customitems, displays, enderchest, entity, events2, events3, events4, fishing, fishing2, gameplay, giveoverflow, gui, gui2, inventory, itemedges, kit, onload, rawtexts, smelt, state, textedges, welcome, world | inventory.behavior.ts:`"invcheck: count=7 gem=2",` |  |
| keyedbossbar | org.bukkit.boss.KeyedBossBar | 0 | verified | keyedBossBar | bossbar, handletexts | bossbar.behavior.ts:`await waitNew(bot, mark, line, 20_000);` |  |
| livingentity | org.bukkit.entity.LivingEntity | 0 | executed |  | conversions, entity, mobcontrol, stale |  |  |
| location | org.bukkit.Location | 0 | verified | location | comparisons, conversions, displays, entity, entitytypes, facing, giveoverflow, interactions, itemedges, mobcontrol, music, oddplaces, onload, stale, state, terrain, varrestart, world, worldborder | terrain.behavior.ts:`if (Math.abs(y - -49) > 0.01) throw new Error(the bot stands at ${y},` |  |
| long | java.lang.Long | 0 | executed |  | blockchanges, boolcond, commands, comparisons, consolehold, conversions, customitems, death, display, displays, enderchest, entity, events4, facing, fontui, functions, gameplay, giveoverflow, gui, gui2, handletexts, interactions, inventory, isset, itemedges, kit, leavesdecay, lists, logic, math, memoryvar, mobcontrol, move, music, numbercompare, oddplaces, onload, orelse, parsenumber, quest, random, rawtexts, sorted, stale, state, table, terrain, text, textedges, time, timespan, varhandles, varindex, varrestart, whilelogic, world, worldborder |  |  |
| lootcontext | org.bukkit.loot.LootContext | 0 | missing |  |  |  |  |
| loottable | org.bukkit.loot.LootTable | 0 | missing |  |  |  |  |
| material | org.bukkit.Material | 0 | missing |  |  |  |  |
| metadataholder | org.bukkit.metadata.Metadatable | 0 | executed |  | displays |  |  |
| minecrafttag | org.bukkit.Tag | 0 | missing |  |  |  |  |
| moonphase | io.papermc.paper.world.MoonPhase | 0 | missing |  |  |  |  |
| nameable | org.bukkit.Nameable | 0 | missing |  |  |  |  |
| named | ch.njol.skript.lang.util.common.AnyNamed | 0 | missing |  |  |  |  |
| node | ch.njol.skript.config.Node | 0 | missing |  |  |  |  |
| number | java.lang.Number | 0 | verified | num | commands, conversions, displays, enderchest, entity, facing, functions, gameplay, gui, gui2, interactions, itemedges, logic, math, mobcontrol, music, numbercompare, oddplaces, orelse, parsenumber, random, stale, state, terrain, textedges, time, timespan, varhandles, varrestart, world, worldborder | math.behavior.ts:`await bot.waitForMessage("math: floor=2, ceil=3, round=3, abs=2.5, sqr` |  |
| numbered | ch.njol.skript.lang.util.common.AnyAmount | 0 | executed |  | textedges |  |  |
| object | java.lang.Object | 0 | executed |  | blockchanges, boolcond, bossbar, chatlog, clicks, comparisons, consolehold, conversions, customitems, death, display, displays, enderchest, entity, entitytypes, events2, events3, events4, facing, fishing, fishing2, fontui, functions, gameplay, giveoverflow, gui, gui2, handletexts, interactions, inventory, isset, itemedges, kit, leavesdecay, lists, loadorder1, logic, math, memoryvar, mobcontrol, move, music, numbercompare, oddplaces, online, onload, orelse, parsenumber, quest, random, rawtexts, smelt, sorted, stale, state, table, terrain, text, textedges, texttags, time, timespan, uuidof, varhandles, varindex, varrestart, welcome, whilelogic, world, worldborder |  |  |
| offlineplayer | org.bukkit.OfflinePlayer | 0 | verified | offlinePlayer | commands, conversions, online, varrestart | commands.behavior.ts:`await waitMsg(a, markA, /^coff p=Ghost$/);` |  |
| particle | org.skriptlang.skript.bukkit.particles.particleeffects.ParticleEffect | 0 | missing |  |  |  |  |
| pigvariant | org.bukkit.entity.Pig$Variant | 0 | missing |  |  |  |  |
| player | org.bukkit.entity.Player | 0 | verified | player | blockchanges, boolcond, bossbar, chatlog, clicks, commands, comparisons, consolecmd, consolehold, conversions, cooldown, customitems, display, displays, enderchest, entity, events2, events4, facing, fontui, functions, gameplay, giveoverflow, gui, gui2, handletexts, interactions, inventory, isset, itemedges, kit, lists, loadorder1, logic, math, memoryvar, mobcontrol, move, music, numbercompare, online, onload, orelse, parsenumber, quest, random, sorted, stale, state, table, terrain, text, textedges, texttags, time, timespan, uuidof, varhandles, varindex, varrestart, welcome, whilelogic, world, worldborder | welcome.behavior.ts:`await bot.waitForMessage(/ようこそ SkriptBot さん、初めての参加です！/);` |  |
| potionaction | org.bukkit.event.entity.EntityPotionEffectEvent$Action | 0 | executed |  | world |  |  |
| potioncause | org.bukkit.event.entity.EntityPotionEffectEvent$Cause | 0 | executed |  | entitytypes |  |  |
| potioneffect | org.bukkit.potion.PotionEffect | 0 | missing |  |  |  |  |
| potioneffecttype | org.bukkit.potion.PotionEffectType | 0 | executed |  | conversions, state |  |  |
| potioneffecttypecategory | org.bukkit.potion.PotionEffectTypeCategory | 0 | missing |  |  |  |  |
| projectile | org.bukkit.entity.Projectile | 0 | missing |  |  |  |  |
| quaternion | org.joml.Quaternionf | 0 | executed |  | displays |  |  |
| queue | org.skriptlang.skript.lang.util.SkriptQueue | 0 | missing |  |  |  |  |
| quitreason | org.bukkit.event.player.PlayerQuitEvent$QuitReason | 0 | missing |  |  |  |  |
| resourcepackstate | org.bukkit.event.player.PlayerResourcePackStatusEvent$Status | 0 | missing |  |  |  |  |
| respawnreason | org.bukkit.event.player.PlayerRespawnEvent$RespawnReason | 0 | missing |  |  |  |  |
| scalableparticle | org.skriptlang.skript.bukkit.particles.particleeffects.ScalableEffect | 0 | missing |  |  |  |  |
| script | org.skriptlang.skript.lang.script.Script | 0 | missing |  |  |  |  |
| short | java.lang.Short | 0 | missing |  |  |  |  |
| skriptpotioneffect | org.skriptlang.skript.bukkit.potion.util.SkriptPotionEffect | 0 | executed |  | conversions, state |  |  |
| slot | ch.njol.skript.util.slot.Slot | 0 | verified | slotItem | conversions, displays, enderchest, entity, events3, fishing, fishing2, gameplay, gui, gui2, itemedges, text | gui2.behavior.ts:`await waitNew(bot, mark, "s10=5 stones");` |  |
| soundcategory | org.bukkit.SoundCategory | 0 | verified | playSound | music | music.behavior.ts:`orb.category === "master" &&` |  |
| spawnreason | org.bukkit.event.entity.CreatureSpawnEvent$SpawnReason | 0 | executed |  | clicks |  |  |
| string | java.lang.String | 0 | verified | str | blockchanges, boolcond, bossbar, chatlog, clicks, commands, comparisons, consolecmd, consolehold, conversions, cooldown, customitems, death, display, displays, enderchest, entity, entitytypes, events2, events3, events4, facing, fishing, fishing2, fontui, functions, gameplay, giveoverflow, gui, gui2, handletexts, interactions, inventory, isset, itemedges, kit, leavesdecay, lists, loadorder1, logic, math, memoryvar, mobcontrol, move, music, numbercompare, oddplaces, online, onload, orelse, parsenumber, priority, quest, random, rawtexts, smelt, sorted, stale, state, table, terrain, text, textedges, texttags, time, timespan, uuidof, varhandles, varindex, varrestart, welcome, whilelogic, world, worldborder | logic.behavior.ts:`await bot.waitForMessage("pong");` |  |
| teleportcause | org.bukkit.event.player.PlayerTeleportEvent$TeleportCause | 0 | executed |  | clicks |  |  |
| teleportflag | org.skriptlang.skript.bukkit.entity.types.TeleportFlagClassInfo$SkriptTeleportFlag | 0 | missing |  |  |  |  |
| textalignment | org.bukkit.entity.TextDisplay$TextAlignment | 0 | verified | setDisplay | displays | displays.behavior.ts:`expect("alignment", sign.raw("alignment"), '"left"');` |  |
| textcomponent | net.kyori.adventure.text.Component | 0 | executed |  | blockchanges, boolcond, bossbar, chatlog, clicks, commands, comparisons, consolecmd, consolehold, conversions, cooldown, customitems, death, display, displays, enderchest, entity, entitytypes, events2, events3, events4, facing, fishing, fishing2, fontui, functions, gameplay, giveoverflow, gui, gui2, handletexts, interactions, inventory, isset, itemedges, kit, leavesdecay, lists, loadorder1, logic, math, memoryvar, mobcontrol, move, numbercompare, oddplaces, online, onload, orelse, parsenumber, priority, quest, random, rawtexts, smelt, sorted, stale, state, table, terrain, text, textedges, texttags, time, timespan, uuidof, varhandles, varindex, varrestart, welcome, whilelogic, world, worldborder |  |  |
| time | ch.njol.skript.util.Time | 0 | executed |  | world |  |  |
| timeperiod | ch.njol.skript.util.Timeperiod | 0 | missing |  |  |  |  |
| timespan | ch.njol.skript.util.Timespan | 0 | verified | timespan | consolehold, conversions, display, displays, handletexts, interactions, itemedges, lists, mobcontrol, music, online, onload, stale, state, time, timespan, whilelogic, worldborder | time.behavior.ts:`"TIME tsdiff=[1 minute]",` |  |
| transformreason | org.bukkit.event.entity.EntityTransformEvent$TransformReason | 0 | missing |  |  |  |  |
| treetype | ch.njol.skript.util.TreeSpecies | 0 | missing |  |  |  |  |
| unleashreason | org.bukkit.event.entity.EntityUnleashEvent$UnleashReason | 0 | missing |  |  |  |  |
| uuid | java.util.UUID | 0 | executed |  | conversions, displays, music, quest, uuidof |  |  |
| valued | ch.njol.skript.lang.util.common.AnyValued | 0 | missing |  |  |  |  |
| vector | org.bukkit.util.Vector | 0 | verified | setDisplay | conversions, displays, entity, oddplaces, world | displays.behavior.ts:`expect("scale", sign.numbers("scale"), [1, 2, 3]);` |  |
| vehicle | org.bukkit.entity.Vehicle | 0 | missing |  |  |  |  |
| villagercareerchangereason | org.bukkit.event.entity.VillagerCareerChangeEvent$ChangeReason | 0 | missing |  |  |  |  |
| villagerprofession | org.bukkit.entity.Villager$Profession | 0 | missing |  |  |  |  |
| villagertype | org.bukkit.entity.Villager$Type | 0 | missing |  |  |  |  |
| weathertype | ch.njol.skript.util.WeatherType | 0 | executed |  | world |  |  |
| wolfvariant | org.bukkit.entity.Wolf$Variant | 0 | missing |  |  |  |  |
| world | org.bukkit.World | 0 | verified | world | conversions, facing, itemedges, mobcontrol, terrain, varrestart, world, worldborder | world.behavior.ts:`await waitMsg(mark, /time=6:0[0-9]/);` |  |
| worldborder | org.bukkit.WorldBorder | 0 | executed |  | worldborder |  |  |
| zombienautilusvariant | org.bukkit.entity.ZombieNautilus$Variant | 0 | missing |  |  |  |  |
