# Other plugins: `definePluginApi`

Part of the [supported subset](../reference.md). Engine only.

`definePluginApi` declares the part of another plugin's public API that
a script uses, and gives typed builders for it. Nobody writes Java: the
engine finds the methods when it loads the script and calls them.
`examples/vault.ts` and its behavior suite run against the real Vault.

```ts
const economy = definePluginApi({
  namespace: "economy",
  plugin: "Vault",
  service: "net.milkbowl.vault.economy.Economy",
  expressions: {
    balance: { args: { player: "player" }, returns: "number", call: "getBalance($player)" },
  },
  conditions: {
    take: {
      args: { player: "player", amount: "number" },
      call: "withdrawPlayer($player, $amount).transactionSuccess()",
    },
  },
});

command("diamond", null, [
  unless(
    economy.take({ player: player(), amount: 50 }),
    send(player(), "A diamond costs 50 coins."),
    stopTrigger(),
  ),
  give(player(), "diamond", 1),
  send(player(), fmt("Left: ", economy.balance({ player: player() }))),
]);
```

For constructs that a plugin of your own offers to skript-ts, with
handlers in Java, there is [`defineExtension`](../extensions.md).
The builders and the rules for names are the same.

## The declaration

| Key                                       | Meaning                                                                                               |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `namespace`                               | a name for this API among the extensions and plugin APIs of your scripts                              |
| `plugin`                                  | the plugin's name, as `/plugins` shows it                                                             |
| `service`                                 | call the service of this type, which a plugin registered with Bukkit's `ServicesManager`              |
| `statics`                                 | call the static methods of this class                                                                 |
| `statements`, `expressions`, `conditions` | what to call: `args`, `call`, and `returns` for an expression; a condition's call returns a `boolean` |

With neither `service` nor `statics`, the calls start on the plugin's
main class. A service is looked up at every call, so it may be
registered late or replaced.

Several scripts can share one declaration by importing it. Declare
each namespace once: in one build, a second declaration of the same
namespace that says anything different — another plugin or service, or
a construct with another call — fails the build instead of quietly
replacing the first. Declaring the very same thing again, as a re-read
of a module does, is fine.

## The call

`call` is written like the Java call: public methods and public fields,
joined with `.`.

- An argument is `$name`, or `null`, `true`, `false`, a number or
  `'text'`. Every name in `args` has to be used.
- When something on the way is `null` or an empty `Optional`, the call
  ends there without a value.
- When methods differ only in the types of their parameters, the type
  further left in the table below wins. When that does not decide it, the
  script does not load, and the message lists the methods: choose with the
  Java type, as in `$amount:int`.

## Values

| Type                                 | Java types it is passed as                                                       | and is read from          |
| ------------------------------------ | -------------------------------------------------------------------------------- | ------------------------- |
| `player`                             | `OfflinePlayer`, `UUID`; for players who are online `Player` and what it extends | `OfflinePlayer`, `Player` |
| `entity`                             | `Entity` and its kinds, `UUID`                                                   | `Entity` and its kinds    |
| `number`                             | `double`, `float`, `BigDecimal`, `long`, `int`, `short`, `byte`                  | every number              |
| `text`                               | `String`, `CharSequence`, `Component`, an enum constant by its name              | the same, `UUID`          |
| `boolean`                            | `boolean`                                                                        | `boolean`                 |
| `location`, `world`, `block`, `item` | `Location`, `World`, `Block`, `ItemStack`                                        | the same                  |
| `timespan`                           | `Duration`                                                                       | `Duration`                |
| `date`                               | `Date`, `Instant`                                                                | the same                  |

- Nothing is called when an argument has no value, or is a player who is
  offline where the method needs a `Player`. A location with no world
  counts as no value, both ways. An `item` argument given as a bare
  item name (`item("stone pickaxe")`) reaches the method as a stack
  of one (a bare `air` as the empty stack); a text value naming a
  material does the same, as no item/text tag is kept on a string.
- A `text` argument is the value as a text, the same text an extension's
  `text()` argument would get: a literal or `fmt()` text has the color
  codes at its very end dropped (they format nothing), while a value's
  own trailing codes — from a variable, say — stay as they are.
- Nothing is called, and the log says so, when a method takes a whole
  number and gets 1.5 or one that is too large, or gets NaN or an infinite
  number.
- A method that returns something else, such as a list or a
  `CompletableFuture`, can only be a statement, which ignores the result.

## Without the plugin

The script loads. The log has one warning, and then statements do
nothing, expressions have no value and conditions are false. The same
goes for a service that no plugin provides. Every API has the condition
`available()` to tell that apart from, say, an empty account:

```ts
unless(economy.available(), send(player(), "The shop is closed."), stopTrigger());
```

A plugin that is installed or exchanged while the server runs counts
after `/skript-ts reload`.

## When something is wrong

| What                                                                   | When it shows                                               |
| ---------------------------------------------------------------------- | ----------------------------------------------------------- |
| a wrong argument or type in the script                                 | type check                                                  |
| a mistake in `call`, or the same namespace declared differently twice  | build                                                       |
| the installed version has no such class or method, or with other types | load: the script is refused, the log names similar methods  |
| the plugin throws an exception                                         | the log; the script goes on as if the plugin were not there |

Only the calls a script uses are checked. What it declares and does not
use cannot keep it from loading.

## What can be called

Only public methods and fields of public classes in the plugin's own
jar, at every step of a call. The JDK, Bukkit, the server and other
plugins are out of reach, and so are packages named `internal`, `impl`,
`nms` or `craftbukkit`. Which method is called is fixed when the script
is built, and [`skript-ts.capabilities.json`](../capabilities.md) lists
the calls.

Calls run on the server's main thread, like every script. A method that
waits for a database or a website makes the whole server wait.
