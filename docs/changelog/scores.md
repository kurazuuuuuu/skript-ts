### Fixed: following a score of another tempo, reloading, and playing on quit

Following another score now begins in the same measure even when the measures are a different length. A reload that changes the number of measures or the introduction goes on from the same measure instead of jumping, and a reload in the middle of the introduction now stays there instead of jumping into the repeating part. A play inside an on-quit handler no longer leaves the music of the player who left behind, so it starts again properly when they come back.

### Added: music that changes without a break (engine-only)

`defineScore` defines music the engine performs for each player on a clock that counts measures. It begins and ends on a bar line, fades, and hands over to another score; variations of one piece stay in step. It goes on through teleports, deaths and reloads. `songNotes` gives the notes of a song as plain data. See [Scores](/docs/reference/scores.md).
