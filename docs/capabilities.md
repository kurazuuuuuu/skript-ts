# Capability manifest

`build` writes `skript-ts.capabilities.json` at the root of the
output directory: for every built script, what it can do beyond its
own variables, read statically from the program. It is for a
deployer (for example an operations agent's lock / audit step) that
reviews scripts before they go live without reading them. The
library function `capabilitiesOf(script)` returns the same record
for one script.

The file is not an `.ir.json`, so the engine never loads it, and
deployment does not copy it to the server.

## Example

For a script with a `/spawn` command that checks a permission and
fetches one URL:

```json
{
  "version": 1,
  "scripts": {
    "spawn.ir.json": {
      "engineOnly": true,
      "events": ["join", "skript-ts-http:httpResponse"],
      "commands": [{ "name": "spawn", "permission": "kama.spawn", "aliases": ["s"] }],
      "permissionsChecked": ["kama.spawn", "kama.vip"],
      "consoleCommands": [],
      "http": [{ "url": "https://api.example.com/v1/x", "origin": "https://api.example.com" }],
      "websocket": [],
      "resourcePacks": [],
      "cloudflare": { "d1": [], "r2": [] },
      "env": [],
      "databases": [],
      "files": { "read": false, "write": false },
      "placeholders": { "serves": [], "evaluates": false },
      "extensions": { "skript-ts-http": "1.0.0" }
    }
  }
}
```

## Fields

| Field                | Source in the script                                                                                                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `engineOnly`         | the script has no `.sk` form (engine builtins, or extensions without `sk`)                                                                                                         |
| `events`             | core event kinds and extension event ids it handles                                                                                                                                |
| `commands`           | `command(...)`: name, permission, aliases, executable-by                                                                                                                           |
| `permissionsChecked` | `hasPermission(...)` names and command permissions                                                                                                                                 |
| `consoleCommands`    | `executeConsoleCommand(...)` texts (these run with full console rights)                                                                                                            |
| `http`               | `httpFetch` / `httpDownload` URLs                                                                                                                                                  |
| `websocket`          | `wsConnect` URLs; `null` for a `wsSend` to a connection that this script does not open                                                                                             |
| `resourcePacks`      | `sendResourcePack` URLs                                                                                                                                                            |
| `cloudflare`         | handles used by D1 queries and R2 operations                                                                                                                                       |
| `env`                | `env(...)` variable names                                                                                                                                                          |
| `databases`          | `dataSource(...)` as `scheme://host[:port]`, or `sqlite`; user, password and path are left out. `null` for a `dbExecute` whose data source is not, or not always, from this script |
| `files`              | file reads (`fileContents` ..., `cfR2Put`) and writes (`fileWrite` ..., `httpDownload`, `cfR2Get`)                                                                                 |
| `placeholders`       | PlaceholderAPI prefixes served (`onPlaceholderRequest`), and whether `placeholderValue` is used                                                                                    |
| `extensions`         | the IR `extensions` record: namespace → version ([extensions.md](extensions.md)); `skript-ts-*` are the [addons](reference/addons.md) in the engine jar                            |

A script that calls [other plugins](reference/plugin-apis.md) also has
`pluginApis`, by namespace; `type` is the service or class, or null for
the plugin's main class:

```json
"pluginApis": {
  "economy": {
    "plugin": "Vault",
    "type": "net.milkbowl.vault.economy.Economy",
    "calls": ["getBalance($player)"]
  }
}
```

Lists are sorted, and identical entries appear once.

## World definitions

A source file that exports a
[`defineWorld(...)`](reference/world-migrations.md)
is not a script and builds to nothing, but when it is in the source
folder (`--src`) it is listed, so that a deployer sees which world its
migrations may rewrite. `build` does not look elsewhere: a `world.ts`
beside the source folder is not listed. The key `worlds`
is left out when the project has none:

```json
"worlds": { "world.ts": { "engineOnly": true, "world": "world" } }
```

## Values known only at runtime

A text built at runtime (a variable, a player name, `env(...)`) is
reported as `null`, never guessed. For URLs, `origin` is still
filled in when the literal text the URL starts with fixes the scheme
and host: `fmt("https://stats.example.net/p/", player())` reports
`{ "url": null, "origin": "https://stats.example.net" }`, while
`fmt("https://", player(), ".example.org/")` reports both as `null`.
A deployer that wants a closed list of destinations should treat a
`null` origin as "anywhere".

What an extension's own handlers do (for example which hosts a
Java handler contacts) is not visible here; the manifest lists the
extension and its version only.

Each script is read on its own. Variables and WebSocket connections
belong to the whole server, so another script can put its own data
source into the variable that this one uses, or open a connection with
the same id. Neither shows here: compare the entries of all scripts.
The same goes inside one script: overwriting a whole list variable
does not clear the recorded data sources of its entries, so a
`databases` entry can keep naming a data source the list no longer
holds, with no `null` to tell. Check such a variable's other writers
before trusting the manifest as a closed list.
