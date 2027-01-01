### Added: conditions for the answer to an NPC

`to` of a choice can now choose the next node by conditions, written like `open`: `to: (p) => [[quest.is(p, "done"), "thanks"], "wait"]`. They are looked at after `run`, so the NPC can say something else when a reward did not fit. Misspelled keys in the nodes of a dialog are now type errors, too. See [NPCs](/docs/reference/npcs.md).
