### Changed: world definitions are an addon with an import of its own

`defineWorld`, `WorldCanvas` and their types are no longer in `skript-ts`. Change the import; nothing else about them changed, and the type check names every place that is left. The `skript-ts world` command and the migration files it already made do not change.

| Name                                                                                                                          | Before      | Now                      |
| ----------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------ |
| `defineWorld`, `WorldCanvas`, `BlockSpec`, `CanvasOptions`, `ConnectOptions`, `WorldCheck`, `WorldDefinition`, `WorldOptions` | `skript-ts` | `skript-ts/addons/world` |

See [Addons](/docs/reference/addons.md) and [World migrations](/docs/reference/world-migrations.md).
