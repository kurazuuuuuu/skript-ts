# Custom functions

Part of the [supported subset](../reference.md).

`defineFunction(name, params, returnType, body)` defines a
function; `param(name, type, default?)` declares a parameter.
Types are `number`, `text`, `boolean`, `player`, `location`,
`object` and their plurals (`numbers`, `texts`, ...), plus the
singular-only gameplay types `block`, `item` and `entity` (see
[Gameplay events](events.md#gameplay-events)). A plural
parameter must be last, and at most one is allowed (the builder
enforces both). `returnType` is one of the same type names, or
`null` for a void function. Inside the body, parameters and
locals are `localVar(name)` / `localList(name)` (`{_name}`,
`{_name::*}`); `returnValue(v)` returns, `stopTrigger()` exits
early, `call(name, ...args)` calls as an expression and
`callStmt(name, ...args)` as a statement. Definitions emit as
Skript `function` sections; the engine registers them from the
IR. Functions are core language — the same script runs under
both runtimes.

**Typed handles: `defineFn`.** `defineFn(name, params,
returnType, body)` runs the same validation as `defineFunction`
and returns a _typed handle_ instead of the bare definition, so
calls through it are checked by the type checker (the string
forms above are unchecked: a misspelled name is just a string,
and `call` / `callStmt` accept any expressions in any count).
`param()` carries its type as a literal, and a handle call's
arguments are a mapped tuple over the parameters' type literals:

- `handle.definition` is the `TopLevel` definition
  `defineFunction` produced. `script()` accepts handles directly
  wherever a definition belongs — it unwraps `.definition` — so
  a handle can be passed to `script()` as-is.
- For a non-void return type the handle itself is callable:
  `handle(...args)` builds the same call expression as
  `call(name, ...args)`. For a void function the handle is **not**
  callable as an expression at the type level; only `.stmt` and
  `.definition` exist on it.
- `handle.stmt(...args)` builds the `callStmt(name, ...args)`
  statement, for void and value functions alike.
- Argument kinds follow the declared type: a `number` parameter
  takes a JS number or an expression, `text` a string or an
  expression, `boolean` a boolean or an expression (the JS
  primitives are normalized to number / text / boolean literals),
  every other singular type an expression only, and a plural
  parameter one expression or an array of expressions (flattened
  into the call's arguments, so a plural call through a handle
  reads `f([a, b])` where `call("f", a, b)` spreads them). A
  plural `numbers` parameter also takes JS numbers, alone or in
  the array.
- One argument per declared parameter is the type-level shape.
  At runtime the handle validates the count again (a `RangeError`
  on the wrong arity, for callers that bypass the types), lets
  trailing parameters with defaults be omitted just like a
  `defineFunction` call, and rejects an argument whose JS kind
  does not match its parameter.

`examples/fnhandles.ts` exercises all of this — an
`mmoXp(player, text) :: number` function called through its
handle in expression and statement positions, a void handle used
only via `.stmt`, and a plural parameter passed an array — and
carries the compile-time negative checks (wrong arity, a text
literal in a player slot, a void handle called as an expression)
as suppressed type errors in a never-called function.

**Branded value kinds (feedback T1, fully rolled out).** Every
expression builder whose result kind is semantically determined
returns a phantom-branded expression type. The original five
kinds — `PlayerExpr`, `EntityExpr`, `BlockExpr`, `ItemExpr`,
`LocationExpr` — cover `player()` / `eventPlayer()` /
`loopPlayer()`, `victim()` / `attacker()` / `eventEntity()` /
`hookedEntity()` / `fishingHook()` / `droppedItemEntity()` /
`lastSpawnedEntity()`, `eventBlock()` / `blockAt()` /
`relativeBlock()`, `eventItem()` / `item()` / `smeltedItem()` /
`itemOfEntity()` / `toolOf()` / `offHandToolOf()` / `slotItem()`
/ `eventCursor()` / the item suffixes (`withName` / `withLore` /
`withAmount` / `withEnchantment`, `customItem()`,
`equipmentOf()`), and `locationOf()` / `location()` /
`offsetLocation()` / `eventLocation()` / `borderCenter()`.
The rollout adds `NumExpr` (number literals, the numeric math /
random builders, and every numeric read: health, coordinates,
amounts, counts, indices, timestamps …), `TextExpr` (string /
format literals and every text-valued read or transform:
`chatMessage()`, `nameOf()`, `uuidOf()`, the text operations,
the file / placeholder / http / cf text readers … — `TextExpr`
is now the `"text"` brand itself rather than a structural
extract of the string / format nodes, which could not cover
those other text nodes), `BoolExpr`, `WorldExpr` (`world()` /
`worldOf()`), `InventoryExpr` (`chestInventory()` /
`currentInventoryOf()` / `eventInventory()`), `BossBarExpr`
(`bossBar()` / `keyedBossBar()` / `keyedBossBarOf()` /
`eventBossBar()`), `TimespanExpr` (`timespan()`,
`differenceBetween()`, the fishing wait / bite readings) and
`DateExpr` (`now()`, `dateFromUnix()`). The brand is type-only
(the runtime node, the IR and the emitted `.sk` are unchanged),
and a `PlayerExpr` is accepted wherever an `EntityExpr` is (a
player is an entity), never the other way round. Expressions
whose kind is genuinely mixed or unknown stay unbranded:
variable / list / call / argument / loop reads, `plus()` and
`arith()` (`+` is also text concatenation), the list-returning
builders, the enum-style literals and reads (`typeOf()`,
`gameModeOf()`, `worldWeather()`, `fishingState()` …), and the
runtime-only handle values (`dataSource()`, paint shapes and
fills — the `GuiHandle` family is likewise a separate system,
not a value kind).

Kind-checked positions come in two tiers. **Strict slots** are
the `defineFn` handle parameters: a parameter declared `player`
/ `entity` / `block` / `item` / `location` (or a plural of one)
accepts only expressions of that brand, so passing e.g.
`victim()` (an entity) into a player parameter — which
otherwise fails silently at runtime with an unset argument —
is a compile error; `number` / `text` / `boolean` parameters
(and their plurals) now likewise reject wrongly-branded
expressions while still accepting JS literals, branded reads
and unbranded expressions. **Lenient slots** are the direct
builder arguments whose kind the construct fixes — the
`…ExprInput` types (`EntityExprInput`, `ItemExprInput`,
`LocationExprInput`, `NumExprInput` (plus plain numbers via
`NumArg`), `TextExprInput`,
`WorldExprInput`, `InventoryExprInput`, `BossBarExprInput`,
…): teleport's target and destination, `healthOf`'s target,
the item arguments of `giveItem` / `setBlockAt` / the slot and
inventory operations, `location()`'s coordinates, the world
arguments of the world builders, the boss-bar arguments, and
so on. A lenient slot accepts a correctly-branded expression
or an **unbranded** one (a variable read, a call result — the
compiler cannot see its kind, and existing programs pass those
through these positions), but rejects a **wrongly-branded**
expression and a **Maybe-branded** one (see [event
contexts](events.md#event-contexts-typed-callbacks-feedback-t2): a Maybe value may have no value at runtime, so it
fills no definite slot of either tier). Values whose kind the
compiler cannot see are branded explicitly with `asPlayer` /
`asEntity` / `asBlock` / `asItem` / `asLocation` / `asNum` /
`asBool` / `asText` / `asWorld` / `asInventory` / `asBossBar` /
`asTimespan` / `asDate`, identity functions that assert the
provenance. Generic positions (comparisons, `fmt()` parts,
`send()` targets, `set()` values, …) accept every brand
unchanged. `tests/branding.test.ts` pins the positive and
negative cases per boundary.

Semantics (verified against the real Skript 2.17.1 with probe
scripts, in value and string positions alike):

- **Resolution is by signature.** Definition order and file
  order do not matter — a function can be called before its
  definition, across files too. Names are **case-sensitive**.
  Overloads (same name, different parameter types) dispatch by
  the argument types. Skript resolves statically, at parse time:
  a wrong arity, a wrongly-typed literal, or an overload called
  through an untyped variable is a parse error there. The engine
  resolves at runtime by the argument values' types (exact-type
  parameters beat `object`); the observable behavior agrees for
  every program whose argument types are statically known.
- **No conversions.** A value whose runtime type does not match
  its parameter — including a numeric text like `"5"` passed to
  a `number` parameter — is not converted: the parameter is
  simply left unset and the body still runs. (What happens next
  is the body's own semantics: arithmetic over the unset
  parameter applies the [missing-operand rule](expressions.md).) A missing
  value passed explicitly does the same and does **not** trigger
  the parameter's default.
- An item name written bare (`item("stone pickaxe")`) binds to an
  `item` parameter as a stack of one (a bare `air` as the empty
  stack) in both runtimes (probed); a text literal there is a load
  error under Skript and no value under the engine. A name in a
  variable binds as an item under both, but the engine keeps no
  item/text tag on a string, so a text variable holding a material
  name also binds to an `item` parameter there (Skript leaves it
  unset); between overloads such a string still loses to `text`
  and `object`. The same holds on the way out: a text value naming
  a material returned from an `item` function gives a stack under
  the engine, where Skript gives no value.
- **Defaults** apply only to omitted trailing arguments. They
  are arbitrary expressions, evaluated at call time _before_ any
  parameter is bound: they can read globals, but they cannot see
  the arguments.
- **Locals are a fresh frame per call**, isolated in both
  directions: a function cannot see its caller's `{_x}`, and its
  own writes never leak back. Nested calls and recursion (which
  works) each get their own frame; globals are shared normally.
  Local lists work like global ones. Function bodies have **no
  event context** — under Skript, `player` inside a function is
  a parse error; the engine's call frames likewise start blank.
- **Return discipline.** `return` requires a value (a bare
  `return` is a parse error under Skript; use `stopTrigger()`).
  A returned value whose runtime type mismatches the declared
  return type makes the call yield _no value_. A value function
  that never returns also yields no value. A plural return type
  wraps a single value into a one-element list and drops
  mismatched elements; assigning a multi-value result to a
  scalar variable yields no value. Whole-list assignment
  (`set(localList("a"), someList)`) replaces the target and
  renumbers to 1..n in iteration order.
- **Plural parameters** accept spread values (`f(1, 2, 3)`), a
  whole list (`f({list::*})`), or a single value; inside, the
  parameter is the local list `{_name::*}`. Calling with zero
  values for a plural parameter does not resolve.
- **A `wait` inside a function detaches the call**: the caller
  resumes the moment the wait starts, a call used as an
  expression yields no value, and the rest of the body continues
  on its own after the delay. A `return` after a wait is a
  **load error** under Skript ("A return statement after a delay
  is useless..."), so loadable programs never contain one; the
  engine accepts the shape and drops the value — the same net
  semantics.

`examples/functions.ts` exercises all of this (a recursive
factorial, defaults, overloads, a plural-parameter sum over a
list-returning function, the mismatch and scope demos, the
detaching wait), and `examples/behavior/functions.behavior.ts`
asserts the identical expectations under both runtimes.

The build warns about a call to a function that no script of the project
defines, and says where the call is; likewise about an
[actor](actors.md) without a definition. The usual reason is a quest or a
boss whose `definitions` are in no script. The engine skips such a call.
Skript reports an error when it loads the script, leaves out the line with the
call, and runs the rest (probed on 2.17.1). The build does not know Skript's
own functions or those of a hand-written `.sk`: a call to one works under
Skript in spite of the warning.
