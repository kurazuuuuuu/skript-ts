# When a script is loaded

Part of the [supported subset](../reference.md). Japanese version:
[on-load.ja.md](on-load.ja.md)

`onLoad([...])` runs once when the script has been loaded: at the start of the
server, and at every reload (`on load:`). Core language, probed against the real
Skript 2.17.1.

```ts
const running = memoryVar("round_running");

onLoad([
  // Only at a start: a memory variable is kept at a reload.
  when(not(isSet(running)), set(variable("rounds"), 0)),
  set(running, true),
  setBlockAt(goal, item("gold block")),
]);
```

- The worlds, the saved variables and the functions of **all** scripts are
  ready, whatever the order of the files.
- There is no player: `player()` loads in Skript, but has no value. And nobody is connected at a
  start. At a reload players may be, so use `loopPlayers()`.
- The bodies of [actors](actors.md) come a tick later.
- A command of your own scripts cannot be run at once in Skript, only after a
  `wait(1, "ticks")`. The engine has them ready.
- Skript runs only the handlers of the scripts that are reloaded
  (`/skript reload shop`). The engine always loads everything, so all of them
  run.
- There may be several, also in one script. They run in the order of the file,
  and with [`loadOrder()`](load-order.md) in the order of the scripts in the
  engine. Skript has no priority and no cancelling for it, so there is no option.
- In the engine, a failure in one handler does not stop the others.

`examples/onload.ts` is a sample, and the suite of the same name reloads it in
both runtimes.
