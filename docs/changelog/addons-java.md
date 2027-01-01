### Changed: the addons have their own namespaces in the engine

**Update the scripts and `skript-ts.jar` together:** build and deploy the scripts again, replace the jar, and then restart the server. This is for scripts that use HTTP, Cloudflare, WebSockets, SQL, files, PlaceholderAPI or named timers; others are not affected, and no source has to change. With only one of the two new, the engine does not load such a script, and the log says:

| New              | In the log, after `Failed to load <script>:`                                                                                                | What to do                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| only the jar     | `the script was built with another version of skript-ts than this skript-ts.jar; build it again, and use the jar of that same version: ...` | build and deploy the scripts again  |
| only the scripts | `extension 'skript-ts-http' 1.0.0 is not registered by any plugin` (or another `skript-ts-` name)                                           | replace the jar, restart the server |

See [Scripts and a jar of different versions](/docs/extensions.md#scripts-and-a-jar-of-different-versions).

- In the IR, and under `extensions` and `events` in `skript-ts.capabilities.json`, the constructs of an addon are in a namespace such as `skript-ts-http` instead of `skript-ts`.
- An addon starts when a script that uses it is loaded, not with the server. Warnings about its settings, such as `http.allowPrivateAddresses`, appear then.
- A plugin can no longer register a namespace that begins with `skript-ts-`.

### Added: more of the Java API for extensions

`VariableRef.setWithEntries` replaces the entries of a variable together with its value, `Template.parameters` has the values of a template ready for a prepared statement, and `RuntimeValue` is for objects of an extension that scripts pass on. See [Engine handlers](/docs/extensions.md#engine-handlers).

### Fixed: SQL columns with capital letters

After `dbExecute`, a script can read the values of a column whose name has capital letters, such as `Name`: `variable("rows", str("name"), num(1))`, in any case, or a loop over `listVar("rows::name")`. Before, they were stored under a name that no script and no loop could reach.
