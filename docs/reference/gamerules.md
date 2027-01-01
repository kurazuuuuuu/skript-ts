# Game rules

Part of the [supported subset](../reference.md).

Reading and writing a world's game rules by their command name.
**Engine-only**: Skript 2.17.1 on Paper 1.21.11 has no working form for
them — probed: no read expression parses, every literal rule name is
rejected at load time ("is not a gamerule"), and the write effect that
parses with a variable name applies no real rule — so a script using
them has no `.sk` form. `examples/gamerule.ts` and its behavior suite
pin the engine behavior.

```ts
setGameRule("advance_time", false),
set(localVar("cramming"), gameRuleOf("maxEntityCramming")),
```

| TypeScript                         | Value                        |
| ---------------------------------- | ---------------------------- |
| `gameRuleOf(name, world?)`         | the rule's value (see below) |
| `setGameRule(name, value, world?)` | writes the rule              |

- **The name is the one the `/gamerule` command takes**:
  `advance_time`, `doDaylightCycle`, `maxEntityCramming`. It is a
  build-time literal, matched without regard to case and underscores —
  `do_daylight_cycle` and `max_entity_cramming` name the same rules.
  Without a world both use the server's main world.
- `gameRuleOf` gives a **boolean** for the on/off rules and a **number**
  for the integer ones — compare with `equals(gameRuleOf("advance_time"), true)`.
  **No value** for an unknown rule, or a world with no value.
- `setGameRule` takes a boolean or a number (a literal or an
  expression). A value of the wrong kind for the rule (a number for an
  on/off rule, a boolean for an integer one) leaves the rule unchanged,
  as does an unknown rule or a world with no value. Numbers are written
  as whole numbers (truncated); a non-finite number, or one outside the
  range of a 32-bit integer, leaves the rule unchanged too. A number
  outside the rule's own range is rejected by the server and likewise
  leaves the rule unchanged, without stopping the trigger.
- Rules are per world: writing one world leaves the others alone.
- **Legacy names keep their legacy meaning.** Paper 1.21.11 renamed most
  rules; the old command names still work here and follow the old
  semantics, measured: `disableRaids` is the other way round from its
  canonical rule `raids` (`disableRaids: true` reads `raids: false`),
  and `doFireTick` is a boolean over the integer rule
  `fire_spread_radius_around_player`: it reads `true` whenever that
  rule is nonzero (3 and 128 both read `true`) and `false` at 0.
  Writing it `true` sets that rule to 128 and writing it `false` sets
  it to 0; a number written to `doFireTick` does nothing. The canonical
  names are the `/gamerule` command's own.
