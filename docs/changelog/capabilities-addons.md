### Fixed: capabilities that the manifest left out

`skript-ts.capabilities.json` did not show everything that a script does with the addons. If you check the file before a script goes live, expect these new values; nothing in the scripts changes.

- `files.read` is `true` for a script that uploads a file with `cfR2Put`.
- `websocket` has `{ "url": null, "origin": null }` when a script sends to a connection that it does not open itself. The server keeps connections for all scripts, so `wsSend` reaches that of another one.
- `databases` has `null` when `dbExecute` uses a data source that is not from the same script, such as one that another script has put into a variable.

See [Capability manifest](/docs/capabilities.md).
