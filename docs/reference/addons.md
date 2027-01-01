# Addons

Part of the [supported subset](../reference.md).

`skript-ts` itself has what every project can use: the forms of Skript and
the parts to build with. What is made for one kind of game, or connects to
something outside the server, is an addon, with an entry of its own in the
same package. There is nothing to install or to switch on. All addons except
quests are [engine-only](../reference.md#the-sk-output).

```ts
import { give, script } from "skript-ts";
import { defineNpc } from "skript-ts/addons/npc";
```

| Import from                     | What it has                                                                                                                                                      |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `skript-ts/addons/boss`         | [`defineBoss`](bosses.md)                                                                                                                                        |
| `skript-ts/addons/cloudflare`   | [R2 objects](cloudflare.md) and D1 queries: `cfR2Put`, `cfD1Query`, `onCfResponse`, ...                                                                          |
| `skript-ts/addons/database`     | [SQL databases](../engine.md#skript-db-slice-1-sql-data-sources): `dataSource`, `dbExecute`, `dbLastError`                                                       |
| `skript-ts/addons/files`        | [Text files](../engine.md#skutilities-slice-1-the-text-file-core): `fileWrite`, `fileContents`, ...                                                              |
| `skript-ts/addons/http`         | [HTTP requests and environment variables](../engine.md#phase-26-http-requests-and-env-a-skript-ts-original-extension): `httpFetch`, `onHttpResponse`, `env`, ... |
| `skript-ts/addons/npc`          | [`defineNpc`](npcs.md)                                                                                                                                           |
| `skript-ts/addons/placeholders` | [PlaceholderAPI](../engine.md#ersatz-slice-1-placeholderapi-integration): `placeholderValue`, `onPlaceholderRequest`, ...                                        |
| `skript-ts/addons/quest`        | [`defineQuest`](quests.md)                                                                                                                                       |
| `skript-ts/addons/timers`       | [Named countdowns](../engine.md#sharpsk-slice-1-timers): `timerCreate`, `onTimerTick`, ...                                                                       |
| `skript-ts/addons/websockets`   | [WebSocket connections](../engine.md#mundosk-slice-1-websocket-client): `wsConnect`, `onWsMessage`, ...                                                          |
| `skript-ts/addons/world`        | [`defineWorld`](world-migrations.md) and `WorldCanvas`                                                                                                           |

## Writing one

An addon is a folder `src/addons/<name>/` whose `index.ts` exports what users
get. It is written like a project of a user:

- It imports only `../../index.js`, the public entry, and the `index.js` of
  other addons. What is missing there becomes public first.
- The core does not import addons. Only the CLI and the preview may.

`pnpm check` stops an import that breaks one of these.

An addon that needs Java defines its constructs with
[`defineExtension`](../extensions.md), in the namespace `skript-ts-<name>`. Its
Java is a class in `engine/src/main/java/net/krz/skriptts/addons/`, listed in
`Addons.java`:

- It uses only `net.krz.skriptts.api`, like a plugin of anybody else, and
  `Json`. What is missing there becomes public first. A test checks this.
- Its `version()` is the `version` in `index.ts`. Raise the minor version of
  both when you add a construct.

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
