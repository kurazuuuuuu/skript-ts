### Added: orElse

`orElse(value, fallback)` (feedback #9) reads the value when it has one and the fallback when it has none — `orElse(variable("coin", player()), 0)` instead of a set followed by an is-set fix-up. It is Skript's own `x otherwise y`, always emitted parenthesized because `otherwise` binds looser than Skript's arithmetic (probed on 2.17.1); the value expression evaluates exactly once either way, only a genuinely absent value falls back (a set `""`, `0` or `false` stands), and the result type comes from the fallback. See [the reference](/docs/reference/expressions.md).
