### Added: `byStage` of a quest

`quest.byStage(p, { notStarted: …, <stage>: …, done: … })` turns one value for each stage into the `[condition, value]` pairs that `open` of an NPC takes. A stage without a value is a type error, so an NPC cannot be left without an answer when a stage is added. See [the reference](/docs/reference/quests.md).
