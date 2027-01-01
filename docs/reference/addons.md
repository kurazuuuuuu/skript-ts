# Addons

Part of the [supported subset](../reference.md).

`skript-ts` itself has what every project can use: the forms of Skript and
the parts to build with. What is made for one kind of game is an addon, with
an entry of its own in the same package. There is nothing to install or to
switch on.

```ts
import { give, script } from "skript-ts";
import { defineNpc } from "skript-ts/addons/npc";
```

| Import from              | What it has                |
| ------------------------ | -------------------------- |
| `skript-ts/addons/boss`  | [`defineBoss`](bosses.md)  |
| `skript-ts/addons/npc`   | [`defineNpc`](npcs.md)     |
| `skript-ts/addons/quest` | [`defineQuest`](quests.md) |

## Writing one

An addon is a folder `src/addons/<name>/` whose `index.ts` exports what users
get. It is written like a project of a user:

- It imports only `../../index.js`, the public entry, and the `index.js` of
  other addons. What is missing there becomes public first.
- The core does not import addons. Only the CLI and the preview may.

`pnpm check` stops an import that breaks one of these.

## For functions that take statements

Two functions help an addon, or a library of your own, that takes statements
from a callback and puts them into a function:

- `requireOwnPlayer(what, statements)` returns the statements, or throws a
  `RangeError` that begins with `what` when `player()` or `eventPlayer()` is
  in them. A function has no such player; the callback has to use the one it
  is given.
- `changedVariables(statements)` is the set of the names of the variables that
  the statements change, also inside `when` and loops. It does not look into
  functions that they call.
