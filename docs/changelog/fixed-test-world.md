### Changed: `verify` runs the behavior suites in a fixed world

Mobs that spawned by themselves and leftovers of earlier suites used to change the result of others. Now nothing spawns by itself, time and weather stand still, and there are no random ticks. Before each suite the difficulty is peaceful, it is a clear morning, and the entities in the loaded chunks except players are removed. A suite of your own that needs hostile mobs or night sets that itself, for example with `t.console("difficulty easy")`.

The game rules and the difficulty stay in the world of `server/` afterwards, so do not run the suites on a server you play on, not even with `--no-fresh`. See [Behavior tests](/docs/verification.md#behavior-tests).

The sandbox also exempts the bots from the kick Paper gives players who send commands in quick succession. A sandbox set up before this keeps its old `spigot.yml` until you run `.github/scripts/verify-sandbox.sh` again.
