### Added: `definePluginApi()`, calling other plugins without Java

A script can declare the part of another plugin's public API that it uses, such as the economy of Vault, and call it with typed builders. It loads without the plugin, too, with a warning in the log. Engine only. See [Other plugins](/docs/reference/plugin-apis.md).

### Fixed: plugin API review follow-ups

Skript-mode deploy and verify no longer delete a `Vault.jar` (or `PlaceholderAPI.jar`) the user placed in the server folder herself: the companion jars are removed only when the deploy marker (`plugins/.skript-ts-deployed.json`) records this tool deploying them there and their bytes are unchanged since, and kept when that cannot be told. Declaring the same namespace differently twice in one build now fails the build instead of silently replacing the first declaration (declaring the same thing again is still fine). A text argument with no value no longer reaches the plugin as a rendered placeholder: nothing is called, as documented. A script the load refuses takes its plugin API declarations back with it, so it cannot refuse a later script for contradicting it. The test-plugin sources are no longer in the npm package.
