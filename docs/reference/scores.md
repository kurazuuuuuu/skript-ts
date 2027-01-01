# Scores: music that changes without a break (engine-only)

Part of the [supported subset](../reference.md).

A [song](audio.md#songs) is played from its first note to its last, and
once it runs, all a script can do is stop it. A score is music the engine
performs on a clock that counts measures, one clock per player. So it can
begin and end on a bar line, fade, and hand over to another score. It has
no counterpart in Skript, and a script with a score is engine-only.

```ts
const bass = { instrument: noteBlock("bass"), part: sequence(["D2", "A1"], "1m") };
const town = defineScore("town", {
  bpm: 75,
  tracks: [
    bass,
    { instrument: noteBlock("harp"), part: sequence(["D4", "A4", "F#4", "E4"], "2n") },
  ],
});
const market = defineScore("market", {
  bpm: 75,
  tracks: [bass, { instrument: noteBlock("pling"), part: sequence(["F#4", "D4"], "1m") }],
});

export default script(
  town.definition, // in exactly one script
  market.definition,
  command("town", null, [
    town.play(player(), { from: market, fadeIn: 2 }),
    market.stop(player(), { fadeOut: 2 }),
  ]),
  command("market", null, [
    market.play(player(), { from: town, fadeIn: 2 }),
    town.stop(player(), { fadeOut: 2 }),
  ]),
);
```

`defineScore(id, options)` takes the tracks, `bpm`, `timeSignature`,
`length`, `maxErrorMs` and `category` of a song. The category is `music`
by default, and there are two differences:

- One measure has to be a whole number of ticks. In 4/4 that is the case
  for every bpm that divides 4800, such as 60, 75, 80, 96, 100, 120 and 150.
- `intro` is the number of measures at the beginning that are left out when
  the score repeats.

| TypeScript                | Meaning                                                                    |
| ------------------------- | -------------------------------------------------------------------------- |
| `score.definition`        | top level: put it in one `script(...)`                                     |
| `score.play(p, options?)` | play it to one player, over and over, until it is stopped                  |
| `score.stop(p, options?)` | end it                                                                     |
| `score.bar(p)`            | the measure the player is hearing, from 0; no value while it does not play |
| `score.notes`, `.timing`  | the notes and lengths as plain data, for a preview or a check              |

| Option of `play` | Default | Meaning (numbers are measures)                                                                         |
| ---------------- | ------- | ------------------------------------------------------------------------------------------------------ |
| `from`           | 0       | the measure to begin with, or another score the player is hearing: in the same measure as that one has |
| `fadeIn`         | 0       | how long it takes to become loud, beginning at 35 %                                                    |
| `delay`          | 0       | how many more measures to wait after the bar line                                                      |

| Option of `stop` | Default | Meaning                                               |
| ---------------- | ------- | ----------------------------------------------------- |
| `fadeOut`        | 0       | how many measures it fades over, from the bar line on |
| `now`            | `false` | at once, without waiting for the bar line             |

For music that follows the players from place to place, see
[Background music](bgm.md), which is made of scores.

## When it changes

- A score begins and ends on the next bar line of what the player is
  hearing. In silence it begins at once. To change over, run `play` of the
  new one and `stop` of the old one in the same tick.
- Playing what plays already changes nothing, so a statement may be run
  again and again. A score that is fading out becomes loud again from where
  it is, and does not start anew.
- A note that two scores play in the same tick, with the same sound and the
  same pitch, is sent once. Its volumes are added up, to at most that of the
  louder score. So what two variations of a piece have in common goes on
  evenly while one becomes the other. A change over with a delayed start
  does not overlap like that: the old score fades out alone and the new
  one enters softly, so a shared note gets quieter and then louder again.
- Scores that change into each other should have the same bpm and time
  signature. Otherwise the bar lines are those of the newcomer, and
  following another score (`from`) keeps the same measure and the same
  place in it, scaled to the new measure's length. A measure number past
  the end wraps into the repeating part; the introduction is played once
  only, never again on a wrap or a reload.
- Notes that sound already ring out.
- A score without tracks is silence; it needs a `length`.

## What it goes on through

| What happens                    | The score                                                                                                        |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| teleport, other world, death    | goes on                                                                                                          |
| scripts are reloaded            | goes on from the same place with the new notes; it ends if its definition is gone or its measures changed length |
| the player leaves, server stops | ends. Nothing is remembered: play it again when they join                                                        |
| the server is slow              | slows down with it                                                                                               |

## How loud

`setScoreVolume(player, volume)` multiplies the volume of every note of every
score the player hears, [background music](bgm.md) included.

- The factor is brought into 0 to 1. The default is 1. A value that is no
  number changes nothing.
- It counts from the next note. Notes that sound already do not change.
- It may be set before any music plays, in `onJoin` too. It outlasts changes
  of score, a stop and a reload of the scripts, and ends when the player
  leaves.
- At 0, and for very soft notes, nothing is sent. The music goes on, and is
  heard from where it is when the volume goes up.

## The game's own music

The game starts its background music by itself, and a server cannot forbid
that. While a score with `hushMusic` plays, the engine therefore sends the
players who hear it packets that stop the game's tracks, those whose names
begin with `music.`: all of them when the music begins, and then one every
four ticks in turn. So a track that starts anyway is heard for some seconds at
most. Only the `music` slider is stopped; jukeboxes and other sounds are left
alone. Players who have turned the music slider down hear no game music.

- `hushMusic` is an option of `defineScore`. By default it is true in the
  category `music` and false in the others.
- [`defineBgm`](bgm.md) sets it true by default, in any category.
- A score in the category `record` is turned up and down by the client's
  "Jukebox/Note Blocks" slider.

`examples/scores.ts` uses all of this, and
`examples/behavior/scores.behavior.ts` checks it on the sound packets that
reach two bots. Bots play no sound: that the client's own music falls silent
was not observed.
