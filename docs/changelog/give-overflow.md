### Docs: give overflow vanishes in both runtimes

The reference now states the plain `give()` overflow rule next to `giveItem`'s (feedback #3): what does not fit **vanishes in both runtimes** — the engine discards `give()`'s un-fitted remainder, unlike `giveItem`, whose remainder drops at the player's feet under the engine. The giveoverflow behavior suite gained a second phase driving plain `give()` into full bags and pinning the empty ground in both modes.
