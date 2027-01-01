### Added: the final damage, sprinting, temporary modifiers and the experience bar as a display

For scripts that keep health or stamina themselves, engine-only: `finalDamage()` and `setFinalDamage()` read and set what a hit really takes, `onToggleSprint` and `isSprinting()` tell when a player sprints, `setAttributeModifier()` changes an attribute without it ever being saved (`removeAttributeModifier()`, `totalAttributeOf()`), and `showExperience()` shows something else in the experience bar (`showRealExperience()`). See [Health and stamina of your own](/docs/reference/vitals.md).
