# Quests

Part of the [supported subset](../reference.md), and an
[addon](addons.md): import it from `skript-ts/addons/quest`. To join a quest to an
NPC and a boss, see [Combining](combining.md).

`defineQuest(id, options)` describes a quest: stages a player goes
through once, in order, and a reward at the end. Both runtimes run it,
because everything it creates is made of ordinary functions and
variables. Which stage exists, and which one counts, is checked by the
types.

```ts
import { asPlayer, attacker, fmt, give, onDeath, script, send } from "skript-ts";
import { defineQuest } from "skript-ts/addons/quest";

const trial = defineQuest("smith_trial", {
  title: "The Smith's Trial",
  first: "hunt",
  stages: {
    hunt: { goal: "Kill zombies", count: 3, next: "report" },
    report: { goal: "Report to the smith", next: "done" },
  },
  onStage: (p, goal) => [send(p, fmt("&6Next: &f", goal))],
  reward: (p) => [give(p, "diamond", 3), send(p, "&aWell done!")],
  noRoom: (p) => [send(p, "&cMake some room first")],
});

export default script(
  ...trial.definitions,
  onDeath([trial.progress(asPlayer(attacker()), "hunt")], { victim: "zombie" }),
);
```

`examples/quest.ts` is the whole program, with commands to accept and
report.

## Options

| Option                          | Meaning                                                                      |
| ------------------------------- | ---------------------------------------------------------------------------- |
| `title`                         | The name players see; also `quest.title`.                                    |
| `first`                         | The stage `start` enters.                                                    |
| `stages`                        | Every stage by name: `{ goal, count?, next }`. The last `next` is `"done"`.  |
| `reward: (p) => Stmt[]`         | Runs once, when the quest is finished.                                       |
| `noRoom?: (p) => Stmt[]`        | Runs instead of `reward` while its items do not fit.                         |
| `onStage?: (p, goal) => Stmt[]` | Runs for every stage that is entered, the first one included, not at `done`. |
| `renamed?`                      | Old stage names and the stage each one is now, as in `{ slay: "hunt" }`.     |

- The quest id and the stage names consist of lower-case letters,
  digits and `_`, and start with a letter. `done` is not a stage name.
- Every stage has to be reached from `first`, and the stages have to
  end at `"done"`. A quest that does not is an error when the script is
  built, as are misspelled stages the types cannot see, for example
  from a file.
- The callbacks must use the player they are given. They run in
  functions, where there is no event, so `player()` and `eventPlayer()`
  are errors.

## Statements and conditions

`definitions` belongs in exactly one script, spread at the top level.
Everything else can be used in any script.

| Method                       | What it does                                                                              |
| ---------------------------- | ----------------------------------------------------------------------------------------- |
| `start(p)`                   | Starts the quest. Nothing happens when `p` started it before, finished or not.            |
| `advance(p, from)`           | Leaves the stage `from`, whatever its count. Nothing happens in any other stage.          |
| `progress(p, stage, by = 1)` | Counts, and leaves the stage when the count is reached. Nothing happens in another stage. |
| `reset(p)`                   | Forgets everything about `p`, who can then start again.                                   |
| `is(p, stage)`               | Condition: `p` is in this stage; `"done"` for finished.                                   |
| `notStarted(p)`              | Condition: `p` never started the quest.                                                   |
| `byStage(p, values)`         | A value for each stage, as `[condition, value]` pairs: see below.                         |
| `goal(p)`                    | The goal as text, with the count: `Kill zombies (1/3)`. No value outside a stage.         |

- `progress` accepts only stages with a `count`.
- The new stage is saved before anything else happens. Repeating a
  step, or taking it late, never moves a player back and never pays a
  reward twice. A killed server is the exception: see
  [What is saved](#what-is-saved).
- Without a player nothing happens: `asPlayer(attacker())` has no value
  when a zombie was killed by a fall or by a skeleton.

An [NPC](npcs.md) that says something else in each stage gets its `open`
from `byStage`. It needs a value for `notStarted`, for every stage and for
`done`: a stage you add later and forget here is a type error.

```ts
open: (p) => trial.byStage(p, { notStarted: "hello", hunt: "busy", report: "thanks", done: "idle" }),
```

## Reward and room

`give` and `giveItem` to the player, written directly in `reward`, are
checked before the quest is finished. If one of them does not fit, the player stays in
the last stage and `noRoom` runs; the next `advance` or `progress`
tries again. Items that fit one by one but not together are paid, and
those left over are dropped at the player's feet, at most 64 in one
piece: more than 99 would be lost when the chunk is unloaded.

- Only what an empty inventory could hold is waited for. A variable
  without a value, or with something that is no item, gives nothing,
  and more than 36 slots of an item is dropped at once; the quest ends
  either way. (The engine takes a text that names an item, such as
  `"diamond"`, for that item; Skript does not.)
- What is wrong for certain is an error when the script is built: air,
  an amount that is not a whole number of at least 1, a text instead of an item.
- These items are worked out before the rest of `reward` runs. An item
  from a variable that `reward` sets first is an error; build it in
  place instead, as in
  `giveItem(p, withName(item("diamond sword"), str("Oath")))`. A
  variable set by a function that `reward` calls is not noticed: the
  item is the one from before the call, or none.
- Room that `reward` itself makes, for example with `removeItem`, does
  not count, because the check comes first.
- Items for somebody else, and items inside another statement such as
  `when`, are not checked. What does not fit is destroyed, except by
  `giveItem` under the engine, which drops it.

## What is saved

The stage is in `{quest_<id>::<uuid>}` and the count in
`{questcount_<id>::<uuid>}`, by UUID in both runtimes. Progress
survives reloading the scripts and restarting the server.

- The stage names are saved. After renaming a stage in a quest that is
  in use, list the old name in `renamed`; otherwise the players in that
  stage are in none. An unknown name is kept, not deleted, so adding
  `renamed` later still helps them.
- Goals, counts and rewards are not saved: a change applies to
  everyone at once. If a count becomes smaller than what a player has,
  the next `progress` ends the stage.

A server that is killed is different (probed on Skript 2.17.1 and
Paper 1.21.11). `/reload confirm` and a normal stop lose nothing.

- The engine starts to save a change within a tick, and a server with
  very many variables needs a moment more to write them (see
  [Engine](../engine.md)). Once the change is written, killing the
  server right after the reward leaves the quest finished, but the
  server itself had not saved the inventory yet, so the items are
  gone.
- Skript writes its variables when the server stops. A single change
  was still not on disk after ten minutes, and killing the server put
  the quest back to where it was at the last start. If the server had
  saved the inventory in the meantime, the player keeps the items and
  can earn the reward again.
