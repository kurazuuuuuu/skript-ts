### Fixed: clicks that never reached a script (engine), and the `hand` option

A right click with the off hand alone, a click into the air (right or left) and a click on an armor stand now run their handlers in the engine, as in Skript. Cancelling a right click now stops both hands, so an off-hand axe can no longer strip a protected log. New in the engine: `onRightClick(body, { hand: "main" | "off" | "any" })` and `clickedHand()`. See [the reference](/docs/reference/clicks.md).
