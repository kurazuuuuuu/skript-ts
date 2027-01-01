### Changed: NPCs, quests and bosses are addons with an import of their own

`defineNpc`, `defineQuest`, `defineBoss` and their types are no longer in `skript-ts`. Change the import; nothing else about them changed, and the type check names every place that is left.

| Name                                                                                  | Before      | Now                      |
| ------------------------------------------------------------------------------------- | ----------- | ------------------------ |
| `defineBoss`, `Boss`, `BossArena`, `BossCtx`, `BossOptions`, `BossPhase`, `BossSkill` | `skript-ts` | `skript-ts/addons/boss`  |
| `defineNpc`, `Npc`, `NpcChoice`, `NpcNode`, `NpcOptions`, `NpcPath`                   | `skript-ts` | `skript-ts/addons/npc`   |
| `defineQuest`, `Quest`, `QuestOptions`, `QuestStage`                                  | `skript-ts` | `skript-ts/addons/quest` |

New in `skript-ts` are `requireOwnPlayer` and `changedVariables`, for libraries that take statements from a callback. See [Addons](/docs/reference/addons.md).
