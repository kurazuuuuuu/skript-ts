### Added: a build warning for missing definitions

The build now warns when a script calls a function, or uses an actor, that no script of the project defines. Leaving `...quest.definitions` or `...boss.definitions` out of `script(...)` was silent until somebody played it. See [Custom functions](/docs/reference/functions.md).
