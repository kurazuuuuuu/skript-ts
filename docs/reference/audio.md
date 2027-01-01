# Sound and music

Part of the [supported subset](../reference.md).

Sound effects, instruments and songs, in three layers. All of it is
core language: the same script runs under Skript (as emitted `.sk`)
and under the engine jar. `examples/music.ts` uses every builder and
`examples/behavior/music.behavior.ts` checks the sound packets two
bots receive (names, volumes, pitches, order and spacing) under both.

## Sound effects

| TypeScript                           | Skript                                                                                                         |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `playSound(name, at, options?)`      | `play sound "<name>" [in <c> category] [with volume <v>] [with pitch <p>] at <location/entity> [to <players>]` |
| `stopSound(name, players, options?)` | `stop sound "<name>" [in <c> category] for <players>`                                                          |
| `stopAllSounds(players, options?)`   | `stop all sounds [in <c> category] for <players>`                                                              |

`playSound` options: `volume` and `pitch` (a number or a number
expression), `category` (`master`, `music`, `record`, `weather`,
`block`, `hostile`, `neutral`, `player`, `ambient`, `voice`) and `to`
(one player, or a list variable of players). The stop builders take
`category`. Probed on the wire against the real Skript 2.17.1:

- Volume and pitch **do** reach the client, in the word order above.
  (Earlier versions of this page said that they did not.) Without a
  value both are 1, and the original clamps neither. The client plays
  pitches of 0.5 to 2 only, so a plain number outside that range is a
  build-time error here. A volume above 1 is not louder; it carries
  further, 16 blocks per 1.
- At a location (or a block) the sound stays there. **At an entity or
  player it follows them**: the packet names the entity.
- Without `to`, everybody in range hears it. With `to`, only those
  players do. A `to` or `at` without a value plays nothing.
- Names resolve through the sound registry, ignoring case. A name that
  is not in it is sent as it is, so sounds from a resource pack work
  (`"example:pack.chime"`). The engine also logs a warning, once, for
  an unknown name in the `minecraft` namespace.
- Without a category, a sound plays as `master`, and **`stopSound`
  stops `master` sounds only**. Pass it the category the sound was
  played with (`record` for instruments and songs). `stopAllSounds`
  without a category stops everything.
- 2.17.1 has no `ui` category (parse error).

## Instruments

An instrument turns note names in scientific pitch notation (`"C4"`,
`"F#3"`, `"Bb5"`) into a sound and a pitch. A number is a MIDI note number
(60 is C4), not a frequency as in Tone.js.

```ts
const harp = noteBlock("harp");
harp.resolve("A4"); // { sound: "block.note_block.harp", pitch: 1.189207 }
harp.triggerAttack("C4", { to: player() }); // a statement
// A chord is an array of statements: spread it into the body.
const body = [...harp.triggerAttack(["C4", "E4", "G4"], { at: locationOf(player()) })];

// Any playsound sound, by the note it is heard as at pitch 1.
const cat = sampler("entity.cat.ambient", "A4");
// Several samples: each note uses the nearest one.
const wide = sampler({ "F#2": "block.note_block.bass", "F#4": "block.note_block.pling" });
```

The pitch is `2^(semitones from the base note / 12)`, so pitch 0.5–2
gives one sample two octaves. The note-block sounds are not in the
same octave:

| Instruments                                       | Base note (pitch 1) | Range   |
| ------------------------------------------------- | ------------------- | ------- |
| `bass`, `didgeridoo`                              | F#2                 | F#1–F#3 |
| `guitar`                                          | F#3                 | F#2–F#4 |
| `harp`, `pling`, `iron_xylophone`, `bit`, `banjo` | F#4                 | F#3–F#5 |
| `flute`, `cow_bell`                               | F#5                 | F#4–F#6 |
| `bell`, `chime`, `xylophone`                      | F#6                 | F#5–F#7 |
| `basedrum`, `snare`, `hat`                        | no definite pitch   | —       |

Sources: the formula and the ranges are those of the Minecraft Wiki's
[Note Block](https://minecraft.wiki/w/Note_Block) page. The base notes
were also measured from the spectrum of the sound files of 1.21.11, in
steps of 17 cents: each has its peak at the note above, the strongest
one except for `chime` and `banjo`, which have louder overtones.

- A note outside an instrument's range is a build-time error that
  lists the note blocks that can play it. It is never moved to another
  octave.
- `"x"` instead of a note is the recorded sound at pitch 1, meant for
  drums and sound effects. Note names work on drums too, with F#4 as
  the recorded sound.
- `triggerAttack` needs `to` (private, following the player unless
  `at` fixes a place) or `at` (everybody around). There is no
  `triggerRelease`: sounds ring out. Cut one with `stopSound`.
- Note blocks play in the `record` category, the "Jukebox/Note
  Blocks" slider, and samplers in `master`; `category` changes it.

## Songs

`defineSong(name, options)` places the notes of its tracks on game
ticks when the script is built. The names and the time notation follow
Tone.js.

```ts
const tune = defineSong("tune", {
  bpm: 150,
  timeSignature: 4, // or [6, 8]
  tracks: [
    { instrument: noteBlock("harp"), part: sequence(["C4", ["D4", "E4"], null, "G4"], "4n") },
    {
      instrument: noteBlock("bass"),
      volume: 0.8,
      part: part([
        ["0:0:0", "C2"],
        ["0:2:0", "G2"],
      ]),
    },
    { instrument: noteBlock("hat"), volume: 0.4, part: noteLoop("x", "8n") },
  ],
});

export const tuneScript = script(
  ...tune.defs, // in exactly one script
  command("tune", null, [tune.play({ to: player(), loop: true })]),
  command("quiet", null, [tune.stop({ to: player() })]),
);
```

| Builder                                  | Tone.js         | Meaning                                                                                                                              |
| ---------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `part(events, options?)`                 | `Tone.Part`     | notes at written times: `[time, note]` or `{ time, note, duration?, velocity? }`; an array of notes is a chord                       |
| `sequence(steps, subdivision, options?)` | `Tone.Sequence` | evenly spaced steps: a note, `chord("C4", "E4")`, `{ note, velocity?, duration? }`, `null` (rest), or an array that divides the step |
| `noteLoop(note, interval, options?)`     | `Tone.Loop`     | the same note at every interval, until the song ends                                                                                 |

Times: `"4n"` (quarter note), `"4n."` (dotted), `"8t"` (triplet),
`"1m"` (measure), `"0:2:0"` (bars:quarters:sixteenths) or a number of
seconds. Part options are `start` and `loop` (a count, or `true` to
repeat until the song ends; once by default, also for `sequence`,
which loops by default in Tone.js), and `part` also takes `loopEnd`.

Song options: `bpm` (120), `timeSignature` (4), `length` (by default
the whole measures the tracks fill), `category` (`record`) and
`maxErrorMs`. Tracks have `volume` (linear, not decibels) and
`category`. A `duration` only decides where the content ends: it does
not cut the sound.

**Playing.** `play({ to: player })` is private and follows the player
(`at` fixes a place instead). `play({ at: place, id: "stage" })` is for
everybody around a place; the `id` names the playback. `loop` is a
count or `true`. `to` is one player (loop over several); without a
value nothing plays. The trigger that calls `play` goes on at once.
`stop({ to })` or `stop({ id })` ends that playback, and `stopAll()`
every playback of the song; notes already sounding ring out.

- Any number of playbacks run at once without affecting each other:
  different songs, and one song for different players or ids. Starting
  a song again for the same target restarts it.
- A private playback ends when its player leaves the server.
- A playback goes on over a script reload, with the notes it started
  with, and can still be stopped. A server restart ends it.

**Timing.** A tick is 50 ms, so a note can sound up to 25 ms from its
written time. The time of each note is rounded, not the gap between
notes, so the error never adds up. (Only a note right before the end can
be further off: it must not pass the start of the next loop.) If the
song is not a whole number of ticks long, the start of each pass is
rounded in the same way. Passes then differ by one tick, and that start
can add up to 25 ms of its own, but no more however long the loop runs.
`song.timing` has the numbers at build time: `seconds`, `ticks`,
`maxErrorMs` (within a pass), `loopErrorMs` (what a pass's start can
add) and `mergedNotes` (notes too close together to get ticks of their
own). With `maxErrorMs` in the options, a larger error within a pass
fails the build. `songNotes(name, options)` gives the notes themselves as
plain data, each on its tick, for a preview or a check. A quarter note is `1200 / bpm` ticks: sixteenths are
exact at bpm 50, 60, 75, 100, 150 and 300, and eighths also at bpm 120
and 200. On a server below 20 ticks per second the whole song slows
down.

**In the output.** A song is a function `skts_song_<name>` made of
`wait` and `play sound` lines, plus an `on quit` handler. The variables
`{skts_song_<name>::*}` and `{skts_song_serial}` hold which playback is
current; do not write to them. Probed for this: `wait` takes only a
constant number of ticks (`wait {_n} ticks` does not parse), and it
waits exactly that many.

Not covered: note blocks placed in the world (reading or setting their
instrument and note), tempo changes inside a song, cutting a note at
the end of its duration, and asking whether a song is playing. For music
that fades or changes into other music, see [Scores](scores.md)
(engine-only).
