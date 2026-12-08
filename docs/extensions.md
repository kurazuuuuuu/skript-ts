# Extensions

An extension adds statements, expressions, conditions and events
to skript-ts without editing the library: no change to the AST
unions in `src/ast.ts`, the emitter or the engine's dispatch.

Status: the TypeScript side (this page) is implemented. The
engine side — a Java API through which a separate Paper plugin
registers the handlers for an extension, and the load-time check
that refuses a script whose extension has no handler — is the
next step. Until it lands, the engine logs an "unknown kind"
warning for an extension node, the same as for any node it does
not know.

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

### Names

- `namespace`: lower-case letters, digits, `-` and `_`, starting
  with a letter. `skript-ts`, `skript` and `minecraft` are
  reserved. A later `defineExtension` with the same namespace
  replaces the earlier one.
- `version`: `MAJOR.MINOR.PATCH`.
- construct and argument names: `^[a-z][A-Za-z0-9]*$`. Builder
  names must be unique within an extension across all four
  categories.

### Argument slots

| Slot type                                                             | Builder accepts                              | In the IR            |
| --------------------------------------------------------------------- | -------------------------------------------- | -------------------- |
| `player` `entity` `block` `item` `location` `world` `timespan` `date` | an expression of that kind (or unbranded)    | the expression node  |
| `number` / `text` / `boolean`                                         | an expression of that kind, or a plain value | the expression node  |
| `any`                                                                 | any expression or plain value                | the expression node  |
| `textLiteral` / `numberLiteral` / `booleanLiteral`                    | a plain TypeScript value only                | the plain JSON value |

A trailing `?` (`"number?"`) makes a slot optional; an absent
optional slot is left out of the node. The builders also check
the arguments at run time: a missing required slot, an unknown
slot, or a wrongly-typed literal throws when the script is built.

Expressions declare `returns` (the slot type names except the
literals). The builder's return type carries the matching brand,
so `coins.balance(...)` is a `NumExpr` and is rejected where a
player is required.

### The .sk form

A construct with an `sk` function emits through it; one without is
engine-only, and a script that uses it is engine-only as a whole
(IR is written, no `.sk`), like the built-in engine-only features.

`sk` receives every expression slot as its emitted Skript
expression text and every literal slot as `String(value)`; an
absent optional slot is `undefined`. It returns:

| Category   | `sk` returns                                             |
| ---------- | -------------------------------------------------------- |
| statement  | the statement line; several lines separated by `\n`      |
| expression | an expression usable in any value position               |
| condition  | the positive condition; `skNot` returns the negated form |
| event      | the header without the trailing `:` (`on rain start`)    |

A negated condition without `skNot` cannot be emitted unless the
emitter can swap it into an else branch; emit throws otherwise.
Extension conditions are not accepted as a `whileLoop` head.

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
