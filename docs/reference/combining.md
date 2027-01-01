# Combining a quest, a boss and an NPC (engine-only)

Part of the [supported subset](../reference.md).

[Quests](quests.md), [bosses](bosses.md) and [NPCs](npcs.md) know nothing
about each other. A story is made by handing the statements and conditions of
one to another. `examples/adventure.ts` is a whole one to copy and change: a
farmer asks for help, the player defeats three zombies and reports back, the
farmer calls a beast, everybody who fights it gets gold, and the farmer thanks
those on the quest. Its behavior suite plays it with two players.

## Where to begin

Write them in this order, because each one uses those before it:

1. **The quest.** Its stages are the story. Make a stage of everything the
   player has to do, and of every talk that moves the story on.
2. **The boss.** It moves the quest on when it is defeated.
3. **The NPC.** It starts the quest, calls the boss, and has something to say
   in each stage.

Then put the `definitions` of all three into `script(...)`.

## The joints

| What happens                          | What to write                                                             |
| ------------------------------------- | ------------------------------------------------------------------------- |
| The NPC says something in each stage  | `open: (p) => quest.byStage(p, { notStarted: "hello", ... })`             |
| An answer accepts the quest           | `run: [quest.start(player())]`                                            |
| A kill counts                         | `onDeath([quest.progress(asPlayer(attacker()), "zombies")], { victim })`  |
| An answer reports back                | `run: [quest.advance(player(), "report")]`                                |
| An answer calls the boss              | `run: [beast.summon()]`                                                   |
| The NPC says something else meanwhile | `[and(quest.is(p, "beast"), beast.alive()), "fight"]`, first in `open`    |
| The boss is defeated                  | `defeated: (p) => [giveItem(p, ...), quest.advance(p, "beast")]`          |
| The quest pays                        | `reward: (p) => [give(p, "emerald", 10)]`, after a last talk with the NPC |

## Worth knowing

- **Which player.** In `say` and `run` of an NPC it is `player()`. The
  callbacks of quests and bosses get theirs as `p`.
- **A fight can end without a winner**, by a reload for example, and a player
  who has left misses the reward. Their quest stays in the stage of the boss,
  so let the NPC offer to call it in that stage, as often as they ask.
- **`defeated` runs for everybody who fought**, on the quest or not. `advance`
  moves only those on who are in the stage it names.
- **Let the quest pay in a stage after the boss.** A reward without room waits
  in the last stage. If that were the stage of the boss, the player would have
  to defeat it again.
- **Use `giveItem` in `defeated`.** What does not fit falls to the ground;
  with `give` it is lost.
- **After an answer that pays, see whether it did:**
  `to: (p) => [[quest.is(p, "done"), "friend"]]`. With `to: "friend"` the NPC
  would say that even if the reward has to wait for room.
- **A boss of the type that is hunted counts as a kill**, too. Take another
  type, or put `when(not(beast.is(victim())), ...)` around `progress`.
- **Forgotten `definitions`:** the build warns when those of a quest or a boss
  are in no script. An NPC without them is just not there.
