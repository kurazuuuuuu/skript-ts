import type { Script, Stmt } from "../src/index.js";
import {
  command,
  defineBgm,
  defineScore,
  equals,
  fmt,
  ifElse,
  isSet,
  localVar,
  loopPlayer,
  loopPlayers,
  nameOf,
  noteBlock,
  onQuit,
  player,
  script,
  send,
  sequence,
  set,
  setScoreVolume,
  str,
  when,
} from "../src/index.js";

// Music that changes without a break (docs/reference/scores.md). The
// three pieces are made for this example. At bpm 150 a measure is 32
// ticks, and all of them share its bar lines.
const bpm = 150;

/** What the town and its market have in common goes on evenly while one becomes the other. */
const bass = { instrument: noteBlock("bass"), volume: 0.5, part: sequence(["C2", "G1"], "1m") };

export const town = defineScore("town", {
  bpm,
  tracks: [
    bass,
    {
      instrument: noteBlock("harp"),
      volume: 0.8,
      part: sequence(["C4", "E4", "G4", "E4", "B3", "D4", "G4", "D4"], "4n"),
    },
  ],
});
export const market = defineScore("market", {
  bpm,
  tracks: [
    bass,
    { instrument: noteBlock("pling"), volume: 0.6, part: sequence(["G4", "C4", "D4", "B3"], "2n") },
  ],
});
/** One measure to begin with, then two that repeat. */
export const forest = defineScore("forest", {
  bpm,
  intro: 1,
  tracks: [
    {
      instrument: noteBlock("iron_xylophone"),
      volume: 0.4,
      part: sequence(["A3", null, "C4", "E4", "D4", "F4"], "2n"),
    },
  ],
});

/**
 * Two background musics on the jukebox slider. The first one still stops the
 * game's own music, which is the default of defineBgm; the second does not.
 */
const jukebox = (name: string, hushMusic?: boolean) =>
  defineBgm(name, {
    bpm,
    category: "record",
    settleSeconds: 0,
    ...(hushMusic === undefined ? {} : { hushMusic }),
    scenes: {
      tune: {
        tracks: [{ instrument: noteBlock("bit"), part: sequence(["C5", "E5"], "2n") }],
      },
    },
  });
const jukea = jukebox("jukea");
const jukeb = jukebox("jukeb", false);

const fade = { fadeOut: 2 };

export const scoresScript: Script = script(
  town.definition,
  market.definition,
  forest.definition,
  ...jukea.definitions,
  ...jukeb.definitions,
  // How loud the scores are, for the player who says so.
  command("volhalf", null, [setScoreVolume(player(), 0.5)]),
  command("volfull", null, [setScoreVolume(player(), 5)]),
  command("voltiny", null, [setScoreVolume(player(), 0.001)]),
  command("volzero", null, [setScoreVolume(player(), -1)]),
  // A variable nobody set is no number: nothing changes.
  command("volbad", null, [setScoreVolume(player(), localVar("unset"))]),
  command("jukea", null, [jukea.play(player(), "tune")]),
  command("jukeb", null, [jukeb.play(player(), "tune")]),
  command("jukeastop", null, [jukea.stop(player(), { now: true })]),
  command("jukestop", null, [
    jukea.stop(player(), { now: true }),
    jukeb.stop(player(), { now: true }),
  ]),
  // All of them may be run again: what plays already goes on.
  command("town", null, [
    town.play(player(), { from: market, fadeIn: 2 }),
    market.stop(player(), fade),
    forest.stop(player(), fade),
  ]),
  // In the same measure as the town: a variation of it.
  command("market", null, [
    market.play(player(), { from: town, fadeIn: 2 }),
    town.stop(player(), fade),
    forest.stop(player(), fade),
  ]),
  // One after the other: a measure to fade, and then the new piece.
  command("forest", null, [
    forest.play(player(), { delay: 1 }),
    town.stop(player(), { fadeOut: 1 }),
    market.stop(player(), { fadeOut: 1 }),
  ]),
  // From the last measure on.
  command("forestend", null, [forest.play(player(), { from: 2 })]),
  command("rest", null, [town.stop(player()), market.stop(player()), forest.stop(player())]),
  command(
    "cut",
    null,
    [town, market, forest].map((score): Stmt => score.stop(player(), { now: true })),
  ),
  // When ScoreBot leaves, everyone who is here is asked for the town.
  // (Only ScoreBot: the suites share one server, and another suite's bot
  // leaving must not start music for everybody.)
  onQuit([
    when(
      equals(nameOf(player()), str("ScoreBot")),
      loopPlayers([town.play(loopPlayer())]),
      // Too late for the one leaving: the volume is not kept.
      setScoreVolume(player(), 0.5),
    ),
  ]),
  command("measure", null, [
    set(localVar("bar"), town.bar(player())),
    ifElse(
      isSet(localVar("bar")),
      [send(player(), fmt("Measure ", localVar("bar")))],
      [send(player(), str("No town"))],
    ),
  ]),
);
