# Extensions

An extension adds statements, expressions, conditions and events
to skript-ts without editing the library: no change to the AST
unions in `src/ast.ts`, the emitter or the engine's dispatch.

An extension has two halves with the same namespace: the
TypeScript definition (`defineExtension`, below) that gives scripts
typed builders and an optional `.sk` form, and the Java handlers
that a separate Paper plugin registers with the engine
([Engine handlers](#engine-handlers)).

To call the API a plugin already has, no handlers are needed:
[`definePluginApi`](reference/plugin-apis.md) makes them from a
declaration in TypeScript.

## Where a feature goes

| Where     | What belongs there                                                                              | Examples                                               |
| --------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| **Core**  | what Skript has as standard, and the basic building blocks that scripts of any kind are made of | variables, events, items, damage, entities, areas      |
| **Addon** | what is not a standard feature of Skript and not meant to be converted to `.sk`                 | Cloudflare, databases, NPCs, quests, bosses            |
| **Game**  | the content and the rules of one project                                                        | its maps, texts and item values, in its own repository |

- Addons are kept in this repository. The core never depends on one, and a
  project chooses those it uses.
- An addon is written with the public API. If that lacks something, the core
  gets a general building block for it; the addon does not reach into the
  library.
- A few addons are TypeScript only (boss, npc, quest). Most of the
  built-in ones need Java in the engine jar — cloudflare, database,
  files, http, placeholders, timers and websockets register their
  builtins through the same extension mechanism described below,
  apart from the core. That mechanism is also open to projects of
  your own: a new addon that needs Java uses it, rather than
  reaching into the core.
- World is the exception to both halves. Its addon
  (`skript-ts/addons/world`, `defineWorld` and `WorldCanvas`) is
  TypeScript only and has no extension namespace: the CLI runs it
  to make the migrations. The Java that applies them
  (`WorldMigrations`) is in the core, held by the plugin directly,
  instead of registering as an addon the way the seven above do.
- Some basic building blocks are engine-only, such as areas and item tags.
  They are in the core all the same: addons and games are built from them.
- Quests are an addon that also works as `.sk`, because they only use
  constructs that have that form. This stays so, and bugs are fixed in both
  runtimes; what is added to them may be engine-only.

Addons are imported from `skript-ts/addons/`; see
[Addons](reference/addons.md), also for how to write one. Some need Java, such
as Cloudflare, HTTP and databases. It is in the engine jar, but apart from the
core: see [below](#builtins-on-the-same-mechanism).

## Defining an extension

```ts
import {
  defineExtension,
  extCondition,
  extStatement,
  onJoin,
  player,
  script,
  when,
} from "skript-ts";

export const coins = defineExtension({
  namespace: "coins",
  version: "1.0.0",
  statements: {
    // No sk function: engine-only.
    give: { args: { target: "player", amount: "number" } },
  },
  expressions: {
    balance: { args: { target: "player" }, returns: "number" },
  },
  conditions: {
    // An sk function makes the construct emit to .sk as well.
    isRich: extCondition({
      args: { target: "player" },
      sk: (a) => `{coins::%uuid of ${a.target}%} > 1000`,
      skNot: (a) => `{coins::%uuid of ${a.target}%} <= 1000`,
    }),
  },
  events: {
    paid: { args: { currency: "textLiteral" } },
  },
});

export default script(
  onJoin([when(coins.isRich({ target: player() }), coins.give({ target: player(), amount: 1 }))]),
  coins.onPaid({ currency: "gold" }, []),
);
```

`defineExtension` returns one builder per construct. Statement,
expression and condition builders take their name; event builders
are `on<Name>` and take `(args, body, options?)`, or
`(body, options?)` when the event has no required argument.
`options.priority` works as on the core events.

The body is an array of statements, or a function that returns one. What the
function is given is the `context` of the event definition, which is the place
for the values that exist in this event only:

```ts
const soldCtx: { price(): NumExpr } = { price: () => shop.price() };

const shop = defineExtension({
  namespace: "shop",
  version: "1.0.0",
  expressions: { price: { args: {}, returns: "number" } },
  events: { sold: { args: {}, context: soldCtx } },
});

shop.onSold((ctx) => [broadcast(fmt("Sold for ", ctx.price()))]);
```

The constant needs its type written out, because it refers to `shop` itself.

### Names

- `namespace`: lower-case letters, digits, `-` and `_`, starting
  with a letter. `skript-ts`, `skript` and `minecraft` are
  reserved, and so is every name that begins with `skript-ts-`: it
  is for the addons of skript-ts, and the engine does not let a
  plugin register it. A later `defineExtension` with the same
  namespace replaces the earlier one.
- `version`: `MAJOR.MINOR.PATCH`.
- construct and argument names: `^[a-z][A-Za-z0-9]*$`. Builder
  names must be unique within an extension across all four
  categories.

### Argument slots

Event arguments take literal slots only: the engine matches a
fired event against each handler's literal arguments, and there
is no trigger to evaluate an expression in at that point.

| Slot type                                                             | Builder accepts                              | In the IR            |
| --------------------------------------------------------------------- | -------------------------------------------- | -------------------- |
| `player` `entity` `block` `item` `location` `world` `timespan` `date` | an expression of that kind (or unbranded)    | the expression node  |
| `number` / `text` / `boolean`                                         | an expression of that kind, or a plain value | the expression node  |
| `any`                                                                 | any expression or plain value                | the expression node  |
| `textLiteral` / `numberLiteral` / `booleanLiteral`                    | a plain TypeScript value only                | the plain JSON value |
| `textListLiteral`                                                     | an array of plain strings only               | a JSON array         |
| `template`                                                            | a text expression, or a plain string         | the expression node  |
| `variable`                                                            | a `variable(...)` only                       | the variable node    |

A trailing `?` (`"number?"`) makes a slot optional; an absent
optional slot is left out of the node. The builders also check
the arguments at run time: a missing required slot, an unknown
slot, or a wrongly-typed literal throws when the script is built.

A `template` slot keeps the literal text of a format apart from
the values of the expressions in it, so the handler can bind or
escape the values instead of pasting them in (the skript-db
builtin binds them as SQL parameters). A `variable` slot gives the
handler a script variable to read and write (for example, to
store a result).

Expressions declare `returns` (the slot type names except the
literals, `template` and `variable`). The builder's return type carries the matching brand,
so `coins.balance(...)` is a `NumExpr` and is rejected where a
player is required.

### The .sk form

A construct with an `sk` function emits through it; one without is
engine-only, and a script that uses it is engine-only as a whole
(IR is written, no `.sk`), like the built-in engine-only features.

`sk` receives every expression slot as its emitted Skript
expression text and every literal slot as `String(value)` (a
`textListLiteral` as its strings joined with `", "`); an absent
optional slot is `undefined`. It returns:

| Category   | `sk` returns                                             |
| ---------- | -------------------------------------------------------- |
| statement  | the statement line; several lines separated by `\n`      |
| expression | an expression usable in any value position               |
| condition  | the positive condition; `skNot` returns the negated form |
| event      | the header without the trailing `:` (`on rain start`)    |

A negated condition without `skNot` cannot be emitted unless the
emitter can swap it into an else branch; emit throws otherwise.

To get the `sk` parameter typed from `args`, wrap the definition
in `extStatement` / `extExpression` / `extCondition` / `extEvent`.
A plain object without an `sk` function needs no wrapper.

The text `sk` returns is not checked: a wrong form is caught only
when `verify` loads the script on the real Skript.

## IR

Each construct becomes one node, with the id
`"<namespace>:<name>"`:

```json
{
  "kind": "extStmt",
  "id": "coins:give",
  "args": { "target": { "kind": "player" }, "amount": { "kind": "number", "value": 1 } }
}
```

The kinds are `extStmt`, `extExpr`, `extCond` and `extEvent`
(a top-level declaration with `args`, `body` and optional
`priority`). A script that uses any extension also gets a
top-level `extensions` record of the namespaces it uses and their
versions:

```json
{ "kind": "script", "body": [ ... ], "extensions": { "coins": "1.0.0" } }
```

Scripts without extensions produce exactly the IR they did before.

## Engine handlers

The engine jar publishes `net.krz.skriptts.api.SkriptTsApi` through
Bukkit's ServicesManager. An extension plugin compiles against
`skript-ts.jar`, declares `depend: [skript-ts]` in its plugin.yml,
and registers its handlers in `onEnable`:

```java
SkriptTsApi api = getServer().getServicesManager().load(SkriptTsApi.class);
Extension coins = api.register(this, "coins", "1.0.0")
        .statement("give", call -> wallet.add(call.player("target"), call.number("amount")))
        .expression("balance", call -> wallet.balance(call.player("target")))
        .condition("isRich", call -> wallet.balance(call.player("target")) > 1000)
        .event("paid");

// Later, on the main thread: run every onPaid handler whose
// currency argument is "gold", with player() set to p.
coins.fire("paid", p, Map.of("amount", 50.0), args -> "gold".equals(args.get("currency")));
```

A handler receives a `Call`: `call.player("target")`,
`call.number("amount")`, `call.text(...)`, `call.value(...)` and
the other accessors evaluate an expression slot (or return a
literal slot as written) and return null when the slot is absent,
has no value, or holds another type. `call.item(...)` is the one
exception: a text naming a material, literal included, becomes a
stack of one (a bare `air` as the empty stack), as a bare item
name does. `call.template(...)` returns
the literal text joined around a hole of your choosing
(`join("?")`) and the values in order (`values()`). `parameters()`
has the values as a prepared statement takes them: what is not a
text, number or boolean is the text a script shows for it.
`call.variable(...)` returns the variable resolved to its storage
name, with `get()` and `set(value)` (null deletes it).
`setWithEntries(value, entries)` also replaces its entries: for
the variable `rows`, the key `name::1` is the entry `rows::name::1`.
The parts of a key are indices as in a script: `Name::01` is the same
key. Numbers are rounded to two decimals, and one as long as an id of 18
digits loses its last ones. Of the entries that get the same key, the
last one stays.
`call.textList(...)` returns a `textListLiteral` slot.
`call.eventPlayer()` is the
running trigger's player, and `call.eventValue(key)` reads a value
passed to `fire` while an extension event's body runs.

### Events that answer, and handlers read at load time

An event can collect answers from its handlers.
`fireForResults` runs the same handlers as `fire` and returns
what they set with `call.setEventResult(key, value)` (a later
handler overwrites an earlier one's key; null removes it). A value
set after the handler waits is not collected.

`handlerArgs(name)` lists the literal arguments of every handler
of an event in the loaded scripts, and `onScriptsLoaded(listener)`
runs after every load and reload, so a plugin can subscribe to
what the scripts ask for:

```java
Extension chat = api.register(this, "chat", "1.0.0")
        .statement("reply", call -> call.setEventResult("reply", call.text("text")))
        .event("ask")
        .onScriptsLoaded(() -> bot.listen(chat.handlerArgs("ask")));

// On the main thread: the reply the onAsk handlers for "help" set, or null.
Object reply = chat.fireForResults("ask", p, Map.of(),
        args -> args.get("topics") instanceof List<?> l && l.contains("help")).get("reply");
```

The builtin PlaceholderAPI bridge works this way: the
`placeholderRequest` handlers' `prefixes` decide which PAPI
expansions exist, and `setPlaceholderResult` is the answer.

Return values of expression handlers: any `Number` (stored as a
Double), String, Boolean, a Bukkit object, or null for no value. An
object of your own that scripts only pass on, like a connection,
implements `RuntimeValue`: `display()` is its text, and
`typeName()` its name in messages (the name of the class, if one of
them fails). A variable keeps it until the server stops, but it is not
saved.
An exception from a handler is logged; a statement then does
nothing, an expression has no value, a condition is false.

### Load-time check

The engine loads scripts on the first server tick, after every
plugin is enabled. A script is refused as a whole (logged, and
counted as failed by `/skript-ts reload`) when:

- a namespace in its `extensions` record has no registration;
- the registration cannot serve the required version: the major
  versions differ, or the registered minor.patch is older;
- it uses a construct the registration does not declare, or
  declares in another category;
- an extension node's namespace is missing from the record.

A registration made after the first load, or replaced, takes
effect on the next `/skript-ts reload`. When a plugin is disabled,
its registrations are removed.

## Builtins on the same mechanism

Parts of skript-ts itself are made with this mechanism, too. No plugin can
register their namespaces.

- Each [addon](reference/addons.md) that needs Java has a namespace of its own,
  `skript-ts-<name>`: `timerCreate` is `skript-ts-timers:timerCreate` in the
  IR. A script that uses an addon has it in its `extensions` record. The Java
  is in the engine jar, and starts when a script that uses it is loaded.
- Builtins of the core, such as the [actors](reference/actors.md), are in the
  namespace `skript-ts`. They are never in the `extensions` record.

### Scripts and a jar of different versions

Update both together: build and deploy the scripts again, replace
`skript-ts.jar` by the one of the same version, and then restart the server.
With only one of them new, the load-time check refuses the scripts that use
what the other side does not know, and loads the others. The log names the
script and says:

- `the script was built with another version of skript-ts than this
  skript-ts.jar`: build the script again, and use the jar of that version.
- `extension 'skript-ts-http' 1.0.0 is not registered by any plugin`, or
  another name that begins with `skript-ts-`: the jar is older than the script.
  Replace the jar and restart the server. This is not a plugin that you have to
  install.
