# Effects (statements)

Part of the [supported subset](../reference.md).

| TypeScript                                        | Skript                                                                                  |
| ------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `send(target, message)`                           | `send "<text>" to <target>` (any expression; text emits quoted, other expressions bare) |
| `broadcast(message)`                              | `broadcast "<text>"` (any expression)                                                   |
| `executeConsoleCommand(command)`                  | `execute console command "<text>"` (any expression; see below)                          |
| `give(target, itemName, amount)`                  | `give <amount> <item> to <target>`                                                      |
| `teleport(target, location)`                      | `teleport <target> to <location>`                                                       |
| `set(variable, value)`                            | `set {var} to <value>`                                                                  |
| `add(variable, value)`                            | `add <value> to {var}`                                                                  |
| `ifElse(cond, then, else?)`                       | `if <cond>:` … `else:` (a boolean expression as `cond` emits as `<expr> is true`)       |
| `when(cond, ...body)`                             | `if <cond>:` … (sugar for `ifElse(cond, body)`)                                         |
| `unless(cond, ...body)`                           | sugar for `ifElse(not(cond), body)` — lowered through `not`, never an empty-then `if`   |
| `stopIf(cond)`                                    | `if <cond>:` / `stop` (sugar for `ifElse(cond, [stopTrigger()])`)                       |
| `loopPlayers(body)`                               | `loop all players:`                                                                     |
| `listAdd(list, value)`                            | `add <value> to {list::*}`                                                              |
| `listRemove(list, value)`                         | `remove <value> from {list::*}`                                                         |
| `deleteVar(target)`                               | `delete {var}` / `delete {list::*}`                                                     |
| `loopList(list, body)`                            | `loop {list::*}:`                                                                       |
| `loopTimes(count, body)`                          | `loop <n> times:`                                                                       |
| `loopRange(from, to, body)`                       | `loop numbers from <a> to <b>:`                                                         |
| `whileLoop(cond, body)`                           | `while <cond>:` (any condition, see [while logic](while-logic.md))                      |
| `wait(amount, unit)`                              | `wait <n> ticks` / `seconds` / `minutes`                                                |
| `returnValue(value)`                              | `return <value>` (inside `defineFunction`)                                              |
| `stopTrigger()`                                   | `stop` (early exit from a trigger or function)                                          |
| `callStmt(name, ...args)`                         | `<name>(<args>)` as a bare statement                                                    |
| `cancelEvent()`                                   | `cancel event` (in a cancellable event handler)                                         |
| `uncancelEvent()`                                 | `uncancel event`                                                                        |
| `setDamage(value)`                                | `set damage to <value>` (inside `onDamage`)                                             |
| `setSmeltedItem(item)`                            | `set the smelted item to <item>` (inside `onSmelt`)                                     |
| `replaceAllIn(var, find, repl, caseSensitive?)`   | `replace all <find> in {var} with <repl>` (`with case sensitivity` when asked)          |
| `replaceFirstIn(var, find, repl, caseSensitive?)` | `replace first <find> in {var} with <repl>`                                             |

**Console command execution** (`executeConsoleCommand`,
ext-console U1): runs a command string as the server
console. This is the subset's **last resort** — a temporary
fill for functionality the subset does not cover — not a
replacement for dedicated builders. The command runs with
**full console permissions**: any string a player can
influence (a command argument, chat text, a variable they
control) becomes a console command with no permission
check of its own, so scripts must treat the input as
trusted or sanitize it themselves. The command's feedback
goes to the console / server log, not to the player who
triggered it, and the statement yields no result value —
there is no success / failure read-back in either runtime.
A leading `/` is accepted (the original's own examples
write `"/stop"`); the engine strips exactly one leading
slash before dispatching. A missing or empty command is a
no-op, and an unknown command does not stop the trigger
(all probed against the real Skript 2.17.1). A malformed
known command does not stop the trigger either (probed
with `setworldspawn 0 61 133 180`, which Paper rejects as
incomplete — `Incomplete (expected 2 coordinates)`):
Skript logs `Failed to execute command: …` at INFO and
execution continues with the next statement. A plugin
command whose executor throws (probed with a throwaway
plugin throwing both a `RuntimeException` and a
`CommandException`) likewise leaves the following
statements running, with Paper itself logging the
exception. The engine mirrors this: it catches
`Exception` (never `Error`) around the dispatch only —
never around the following statements — logs one warning
naming the command and the root cause, and continues. For a
malformed command that line is all; for any other failure the
engine logs the exception with its stack trace too, because
Paper does not always log it: probed on the engine, a
throwing plugin command run from a periodical left no trace
of Paper's own, while one run from a command was logged by
Paper itself (other events were not probed). The probed
syntax family: `execute console command %text%` (the form
this builder emits), `make console execute [command]
%text%` and bare `execute command %text%` all parse and
run as console; the player form `make %player% execute
command %text%` also exists in the same family but is
deliberately **not** offered — this subset's scope is
console execution only, and the console forms stand alone
without it. No `as op` suffix parses on any of these
forms in 2.17.1 (probed on the console and player forms
alike). `examples/consolecmd.ts`
exercises the fixed, slashed and argument-built forms,
plus a malformed command followed by another statement,
and `examples/behavior/consolecmd.behavior.ts` asserts the
identical console `say` broadcasts and the continuation
after the malformed command under both runtimes.

Inside a `command()` body, a dispatched command does not run
at once: Paper holds it back until the body ends or reaches a
`wait`. The statements after it do not see what it does:

```ts
command("reward", null, [
  loopPlayers([
    executeConsoleCommand(fmt("give ", nameOf(loopPlayer()), " dirt 5")),
    broadcast(itemCountIn(loopPlayer(), item("dirt"))), // 0, not 5
  ]),
]),
```

- `setBlockAt` after a `setblock` of the same position is
  overwritten by it, for the same reason.
- It does not matter whether a player or the console gave the
  outer command. A function that the body calls is still
  inside it.
- **To keep the written order**, put `wait(1, "ticks")` before
  the first command, or use a statement instead of a command
  where there is one (`give`, `setBlockAt`): statements always
  act at once.
- After a `wait`, in `every(...)` and in events, commands run
  in place.
- An event that a command causes is inside that command, so
  commands in its body are held back as well: `onDamage` after
  `/damage`, `onDeath` after `/kill`, `onLoad` after
  `/skript-ts reload`. When no command is the cause, a fall
  for example, the same events run them in place.

(Measured with the same result under Skript 2.17.1 and the
engine on Paper 1.21.11, and with the engine on Paper 26.4.1:
commands given by a player, by the console, by `execute run`
and by another command; `onJoin`, `onQuit`, `onToggleSneak`,
`onChat`, `onLeftClick`, `onRightClick`, `onBlockBreak`,
`onDrop`, `onInventoryClose`, `onDamage`, `onDeath`, and
`onRespawn`; `onLoad` with the engine only.
`examples/behavior/consolehold.behavior.ts` pins the bodies
of commands.)
