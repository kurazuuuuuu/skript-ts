### Added: regained health, food changes, exhaustion and what a player is doing

For scripts that put their own costs on healing and eating, engine-only: `onRegain` reads and sets how much health comes back and why (`regainAmount()`, `regainReason()`, `setRegainAmount()`), `onFoodChange` says how the food level is about to move and whether eating caused it (`foodChange()`, `eatingFood()`), `onExhaust` (optionally by reason) and `exhaustionOf()` / `setExhaustion()` handle tiredness, and `nutritionOf()` reads what an item fills. The conditions `isGliding()`, `isInWater()` and `isRiding()` say what a player is doing. See [Regained health, food and exhaustion](/docs/reference/hunger.md).

Fixed: eating a candle cake (plain or coloured) now also reads as eating in `eatingFood()`, so a cost on eating cannot be dodged that way. And a text argument to a plugin method no longer arrives with its trailing color codes.
