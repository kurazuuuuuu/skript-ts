### Added: memory-only variables

`memoryVar(name, ...indices)` and `memoryList(name)` (feedback #7) are `variable()` / `listVar()` under a `-`-prefixed name. Neither runtime writes them to its store file — Skript's `variables.csv` (probed on 2.17.1: gone at a restart, kept across a reload) or the engine's `variables.json`, where changing only memory variables no longer schedules a save either. Session state like a player's last place stays out of the file both runtimes write on every change. See [the reference](/docs/reference/variables.md).

**Changed in the engine:** a variable you already named with a leading `-` (`variable("-score")`) used to be saved and no longer is, matching Skript. The entries already in `variables.json` are dropped at the next save, so rename such a variable before updating if you need it to last.
