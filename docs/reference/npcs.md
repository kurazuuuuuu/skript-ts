# NPCs (engine-only)

Part of the [supported subset](../reference.md), and an
[addon](addons.md): import it from `skript-ts/addons/npc`. To give an NPC a quest and a
boss, see [Combining](combining.md).

`defineNpc(id, options)` describes a character that stands at its place and
talks to whoever right-clicks it. It is made of an [actor](actors.md), a
right-click event and [choices in the chat](choices.md), so a script with an
NPC is engine-only. An NPC knows nothing about quests or shops: conditions and
statements connect it to them. `examples/npc.ts` and its behavior suite pin
what is written here.

```ts
const served = memoryVar("served", player());

const baker = defineNpc("baker", {
  at: [10.5, 64, -3.5, 180],
  name: "&6Baker",
  open: () => [[equals(served, true), "again"], "hello"],
  dialog: {
    hello: {
      say: ["The bread is still warm.", "Would you like some?"],
      choices: {
        yes: { label: "&a[Yes]", to: "here", run: [give(player(), "bread", 1), set(served, true)] },
        no: { label: "&c[No]", to: null },
      },
    },
    here: { say: ["Here you are."] },
    again: { say: ["One loaf each, I am afraid."] },
  },
});

export default script(...baker.definitions);
```

| Option                                       | Default      | Meaning                                                                                                            |
| -------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------ |
| `at`                                         |              | where it stands: `[x, y, z]` or `[x, y, z, yaw, pitch]`                                                            |
| `world`, `skin`, `lookAtPlayers`, `displays` |              | as for [`defineActor`](actors.md)                                                                                  |
| `name`                                       |              | over its head, and in front of each line as `name: line`                                                           |
| `role`                                       | none         | a second line under the name; see [Displays on actors](actor-displays.md#the-role-of-an-npc)                       |
| `onSpawn`                                    | nothing      | `(self) => Stmt[]`, each time the body appears: equipment, for example                                             |
| `open`                                       |              | `(player) => [...]`, the node a conversation starts with                                                           |
| `dialog`                                     |              | the nodes: `{ say, choices? }` by name                                                                             |
| `secondsPerLine`                             | `1.5`        | the time between two lines; 0 sends them at once                                                                   |
| `secondsToChoose`                            | `60`         | how long the choices can be clicked                                                                                |
| `range`                                      | `8`          | how near the player has to be when they click a choice, in blocks; `Infinity` for anywhere while the body is there |
| `format`                                     | `name: line` | `(line) => text`, what a line looks like: `(line) => fmt("&7<Baker> &f", line)`                                    |

- `open` lists `[condition, node]` pairs and takes the first that holds. A
  node without a condition can only be the last entry. When nothing holds, the
  NPC does not answer.
- The lines in `say` and the `label` of a choice are texts with color codes, or
  expressions such as `fmt("Hello, ", player(), "!")`.
- The choices of a node appear after its last line. A click runs `run` first, and then goes on with the node `to`;
  `null` ends the conversation. `to` can also choose the node, in the same way as `open`:
  `to: (p) => [[quest.is(p, "done"), "thanks"], "wait"]`. The conditions are
  looked at after `run`, and if none holds the conversation ends. When `run` stops the trigger, for example with
  `stopIf`, the NPC says no more.
- `player()` is the player in the conversation, in all of these.
- A misspelled node in `open` or `to` is a type error. In a dialog the types do
  not know it is a `RangeError`, and so is a node that nothing leads to.
- The id, the nodes and the choices are named with lower-case letters, digits
  and `_`, starting with a letter.

`baker.definitions` belongs in exactly one script; the build warns when it is
in none. `baker.entity()` is the
body, without a value while its chunk is not loaded. It is the actor
`npc_<id>`: `removeActor("npc_baker")` and `summonActor("npc_baker")` work.

## Conversations

- A player is in one conversation at a time, and each player in their own.
  Another click on the NPC starts over, and a click on another NPC ends the first
  conversation, unless that NPC does not answer. What was left to say is not said, and choices from before no
  longer work.
- A conversation is not saved. It ends when the player leaves the server, on a
  reload of the scripts and on a restart. What `run` did stays.
- The body is there whenever its chunk is loaded, and only once; see
  [actors](actors.md#when-it-is-there). Without its body the NPC says no more, and it
  does not go on when it is back. Choices already shown work again then.
- A click on the NPC does not use the item in the player's hand on it.
- The NPC cannot be pushed, and only creative players, `/kill` and the void can
  hurt it.
- A click on a choice from further away than `range`, or while the body is not
  there, does nothing and ends the conversation. The player has to come back and
  click the NPC again.
