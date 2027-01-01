### Changed: the addons have their own namespaces in the engine

**Build all scripts again when you install the new `skript-ts.jar`.** The engine refuses a script that uses HTTP, Cloudflare, WebSockets, SQL, files, PlaceholderAPI or named timers when the script and the jar are from different sides of this change, and the log says what to do. See [Scripts and a jar of different versions](/docs/extensions.md#scripts-and-a-jar-of-different-versions). Other scripts are not affected, and no source has to change.

- In the IR, and under `extensions` and `events` in `skript-ts.capabilities.json`, the constructs of an addon are in a namespace such as `skript-ts-http` instead of `skript-ts`.
- An addon starts when a script that uses it is loaded, not with the server. Warnings about its settings, such as `http.allowPrivateAddresses`, appear then.
- A plugin can no longer register a namespace that begins with `skript-ts-`.

### Added: more of the Java API for extensions

`VariableRef.setWithEntries` replaces the entries of a variable together with its value, `Template.parameters` has the values of a template ready for a prepared statement, and `RuntimeValue` is for objects of an extension that scripts pass on. See [Engine handlers](/docs/extensions.md#engine-handlers).
