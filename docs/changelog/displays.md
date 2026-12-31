### Added: display entities

`spawnTextDisplay`, `spawnBlockDisplay` and `spawnItemDisplay` put floating texts, block models and items into the world. `setDisplay` changes them, `animateDisplay` moves them smoothly, `mountDisplay` seats them on an entity, and `displayTagged` / `displaysTagged` find them again after a restart. They work in both modes. See [Display entities](/docs/reference/displays.md).

The engine's `teleport` now moves any entity, as Skript does; until now it moved players only.
