# Choices in the chat

Part of the [supported subset](../reference.md).

A line of clickable labels, for a conversation or a yes / no question.
**Engine-only**: Skript cannot answer a click on a text without a command,
so a script that uses these builds only an `.ir.json`. `examples/choices.ts`
and its behavior suite pin what is written here.

```ts
command("elder", null, [
  send(player(), "&e[Elder]&r Will you help us?"),
  sendChoices(player(), "elder", { yes: "&a[I will]", no: "&c[Not today]" }, { seconds: 30 }),
]);

onChoice("elder", (ctx) => [
  ifElse(
    equals(ctx.choiceKey(), str("yes")),
    [send(ctx.player(), "Thank you!")],
    [send(ctx.player(), "What a pity.")],
  ),
]);
```

| TypeScript                                   | Meaning                                                                         |
| -------------------------------------------- | ------------------------------------------------------------------------------- |
| `sendChoices(player, id, choices, options?)` | send one chat line with the labels, in the order of the object                  |
| `onChoice(id, body)`                         | runs when a player clicks a choice of this id; `player()` is that player        |
| `choiceKey()`                                | the key of the clicked choice, inside `onChoice`; also `ctx.choiceKey()`        |
| `seconds` (option)                           | how long the choices can be clicked, default 60; a finite number greater than 0 |

- `id` and the keys are lower-case letters, digits and `_`, starting with a
  letter. Anything else is a `RangeError`, and so are no choices at all and a
  plain number of seconds that is not allowed. A computed one counts as 60.
- A label without a value, or an empty one, is left out. Nothing is sent when
  that leaves no label; earlier choices with the same `id` end all the same.
- When the target is no player, nothing happens.

## Which clicks count

The server decides; the client is not trusted. A click runs the handlers
only when that very player was sent that very choice and it is still open.
Any other click does nothing and says nothing. Choices end

- with the first click on one of them: there is one answer per
  `sendChoices`,
- when the player is sent new choices with the same `id` (other ids stay
  open),
- when the time is up,
- when the player leaves the server, and on a restart or a reload of the
  scripts.

The labels stay in the chat after that. A handler may send new choices with
its own id, which is how a conversation goes on.

The choices check nothing else. If the player must still be near the NPC or
hold an item, check it in the handler.

## In behavior tests

`bot.chatButtons()` lists the labels a bot has received, each with its `text`
and `id`, and `bot.pressChatButton(id)` clicks one.
