### Added: a world border that moves over a time

`setBorderSize` takes a time as its third argument, and the border grows or shrinks to the size meanwhile. See [World borders](/docs/reference/world-border.md).

### Changed: world borders work under Skript, too

`setBorderSize`, `setBorderCenter`, `borderSize` and `borderCenter` were engine-only and now have a `.sk` form. In the engine, a size or a center beyond the limits is brought to the nearest one allowed, as in Skript.
