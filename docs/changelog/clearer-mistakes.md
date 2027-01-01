### Changed: clearer messages for two mistakes

A misspelled `next` of a quest stage is now reported where it is, with the names there are (`Did you mean '"report"'?`) instead of "not assignable to type 'never'", and a misspelled key of a stage such as `cuont` is a type error as well. The build now also warns about an NPC whose `definitions` are in no script. See [Quests](/docs/reference/quests.md) and [NPCs](/docs/reference/npcs.md).
