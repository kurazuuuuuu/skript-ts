### Added: `definePluginApi()`, calling other plugins without Java

A script can declare the part of another plugin's public API that it uses, such as the economy of Vault, and call it with typed builders. It loads without the plugin, too, with a warning in the log. Engine only. See [Other plugins](/docs/reference/plugin-apis.md).
