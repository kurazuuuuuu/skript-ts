# Background music by place (engine-only)

Part of the [supported subset](../reference.md).

`defineBgm` keeps the music going while players walk from place to place.
It is made of [scores](scores.md), one per scene, and decides which of them
a player hears, when it changes, and how. Where a player is, is up to the
script.

```ts
const bgm = defineBgm("bgm", {
  bpm: 75, // one tempo for all scenes, so that their measures coincide
  scenes: {
    town: { key: "D", tracks: townTracks },
    market: { key: "D", tracks: marketTracks, variationOf: "town" },
    forest: { key: "Bm", tracks: forestTracks },
    cave: { key: "F", tracks: caveTracks },
    shrine: {}, // no tracks: silence
    fight: { key: "D", tracks: fightTracks, priority: 1 },
  },
});

export default script(
  ...bgm.definitions, // in exactly one script
  every(10, "ticks", [
    loopPlayers([
      when(isInArea(loopPlayer(), "forest"), bgm.play(loopPlayer(), "forest")),
      when(isInArea(loopPlayer(), "town"), bgm.play(loopPlayer(), "town")),
    ]),
  ]),
);
```

| TypeScript                            | Meaning                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------ |
| `bgm.definitions`                     | top level: spread them into one `script(...)`                                        |
| `bgm.play(p, scene)`                  | the scene for the place the player is in: a name, or a text expression               |
| `bgm.overlay(p, scene)`, `endOverlay` | put a scene with a `priority` on top of the place, such as a fight, and take it away |
| `bgm.stop(p)`, `stop(p, { now })`     | fade out, or stop at once. The next `play` begins again on the terms below           |
| `bgm.scene(p)`, `isPlaying(p, scene)` | the scene the player is hearing, and whether it is this one                          |
| `bgm.scores`                          | the [scores](scores.md) by scene, for a preview                                      |

All statements may be run again and again. What is the case already changes
nothing.

| Option          | Default | Meaning                                                                            |
| --------------- | ------- | ---------------------------------------------------------------------------------- |
| `bpm`           |         | the tempo of every scene. `timeSignature` and `category` (`music`) are shared, too |
| `hushMusic`     | `true`  | stop [the game's own music](scores.md#the-games-own-music), whatever the category  |
| `settleSeconds` | 1       | how long a player has to stay in a new place before the music follows              |
| `fade`          | 2       | over how many measures two scenes overlap                                          |
| `resumeSeconds` | 90      | a scene that was left no longer ago goes on near the place it had reached          |
| `phrase`        | 4       | it goes on at the beginning of a phrase, which has this many measures              |

Each scene takes `tracks`, `length`, `intro` and `maxErrorMs` as a score
does, and these:

| Scene option  | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `key`         | `"D"`, `"F#"` or `"Bbm"`: decides whether two scenes overlap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `blend`       | `"overlap"` or `"apart"` decides it whatever the keys say. Of two scenes that disagree, `"apart"` wins                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `variationOf` | the other scene this one varies, with as many measures. They change in the same measure, and the notes they share go on evenly. When a far-apart scene left just before makes the variation wait out its fade, the other scene fades over the same measures, so the shared notes go on through the wait too — provided it has begun sounding; replaced before it begins, it is simply taken away, and the wait is silent. In that wait they fade out with the old scene and enter softly with the new one, so they get quieter and then louder again instead of staying level |
| `priority`    | makes it a scene for `overlay`. The highest one on top is heard                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

## How it changes

- **When.** Once the player has stayed for `settleSeconds`, the next bar line
  changes the scene. With the defaults at bpm 75, where a measure is 3.2
  seconds, that is 1 to 4.2 seconds after they came. Someone who walks to and
  fro on a boundary hears no change. To and from an overlay there is no wait
  but that for the bar line. When the new scene then begins depends on what
  is sounding:
  - Nothing is sounding and the deck is empty — no scene played yet, a
    `stop(p, { now: true })`, or a `stop` whose fade-out has finished: it
    begins at once, in that same tick. One exception: a scene apart from
    a scene left within the last `fade + 2` measures in a definition with
    variations, `fade + 1` in one without (plus a second — how long a
    fade-out may still be running) still waits `fade + 1` measures, deck
    empty or not. Leaving a scene
    by a change or a fading `stop` records when it was left, so after a
    fading `stop` this exception is the rule for a far-apart scene;
    `stop(p, { now: true })` records nothing, so the scene it cut causes
    no such wait by itself.
  - A scene is still sounding or fading out — a silent scene (one without
    tracks) included: the new scene begins on the next bar line, plus the
    `delay` measures the rules below add. Right after a `stop` without
    `now` is this case, not the one above: the old scene fades over `fade`
    measures from the next bar line, a neighbouring scene begins on that
    bar line over the fade, and a far-apart one begins `fade + 1` measures
    after it, for one measure with neither sounding.
- **Neighbouring keys overlap.** The old scene fades while the new one
  becomes loud, over `fade` measures. Two keys do that when they share all
  notes but one at most: D major with B minor, A major and G major, for
  example. A scene without a key goes with every other.
- **Others follow each other.** The old scene fades over one measure. The new
  one begins on the next bar line, softly, and becomes loud over `fade`
  measures. The same holds against a scene that is still fading out from
  before: changing again at once does not let a far key sound through it;
  the new scene waits until that fade is over.
- **Turning back** while a scene is still fading makes it loud again from
  where it is, also through a silent scene or a stop.
- It goes on through teleports, deaths, other worlds and a reload of the
  scripts. Leaving the server forgets everything.
- While it plays, the engine keeps
  [the game's own music](scores.md#the-games-own-music) silent, in a scene
  without tracks, too.

Players turn the volume up and down with
[`setScoreVolume(player, volume)`](scores.md#how-loud), which covers every
scene.

Call `play` more often than `settleSeconds`, because only what it is told can
count as having stayed. A `scene` text that names no scene is silence. To let
players turn the music off, keep the choice in a variable of your own: run
`stop(p, { now: true })`, and `play` only while it is on.

`examples/bgm.ts` uses all of this, and `examples/behavior/bgm.behavior.ts`
checks it on the sound packets that reach a bot. The sandbox has one world, so
going to another world is not part of that test.
