# Join and quit messages

Part of the [supported subset](../reference.md).

Replaces the "<name> joined the game" and "<name> left the
game" lines the server sends to everyone. **Engine-only**: a
script using this has no `.sk` form. `examples/joinquit.ts` and
its behavior suite pin what follows, on Paper 1.21.11.

```ts
onJoin([setJoinMessage(fmt("<#FF8800>+ ", player()))]);
onQuit([setQuitMessage(null)]); // no line
```

| TypeScript             | Where                   | Meaning                          |
| ---------------------- | ----------------------- | -------------------------------- |
| `setJoinMessage(text)` | `onJoin`, `onFirstJoin` | The join line; `null` sends none |
| `setQuitMessage(text)` | `onQuit`                | The quit line; `null` sends none |

- The text goes through the same showing path as `send`:
  `fmt()`, `<#RRGGBB>`, `§` and `&` codes.
- A text with no value (an unset variable) changes nothing.
  Only a literal `null` removes the line.
- An empty text shows no line either.
- A first join runs `onFirstJoin` and `onJoin` handlers
  together. When both set the message, the one that runs later
  wins: by priority, then in the order of the script.
- A kick runs `onQuit`, and the quit message set there is the
  one sent.
- The server log shows the replaced line. With `null` it has no
  join or quit line. Lines such as "lost connection" stay.

## When nothing happens

The statement does nothing, and the ones after it run:

- in any other event, in a command, or in a function (a
  function has no event);
- after a `wait` (the server has already sent its line).

The build does not refuse these.
