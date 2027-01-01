import type { NumArg, NumExpr, PlayerExprInput, Stmt, TopLevel } from "../../ast.js";
import type { SongNote, SongOptions } from "../../audio-api.js";
import { songNotes } from "../../audio-api.js";
import { defineBuiltins } from "../../extension.js";

// ---------------------------------------------------------------------------
// Scores (engine-only): music that the engine performs for one player. A song
// (defineSong) is a function full of waits, so nothing can be changed about it
// once it runs. Here the engine holds the notes and a clock that counts the
// measures, and so it can begin and end on a bar line, fade, and hand over
// from one score to another (docs/reference/scores.md).
// ---------------------------------------------------------------------------

const scores = defineBuiltins({
  statements: {
    setScoreVolume: { args: { player: "player", volume: "number" } },
    playScore: {
      args: {
        player: "player",
        id: "textLiteral",
        from: "number?",
        follow: "textLiteral?",
        fadeIn: "number?",
        delay: "number?",
      },
    },
    stopScore: {
      args: { player: "player", id: "textLiteral", fadeOut: "number?", now: "booleanLiteral?" },
    },
  },
  expressions: {
    scoreBar: { args: { player: "player", id: "textLiteral" }, returns: "number" },
  },
  events: {
    defineScore: {
      args: {
        id: "textLiteral",
        barTicks: "numberLiteral",
        bars: "numberLiteral",
        intro: "numberLiteral",
        category: "textLiteral",
        // Only when it differs from what the category gives: true for "music".
        hushMusic: "booleanLiteral?",
        // The distinct sounds, "<category> <name>", and the notes:
        // "<tick> <index of the sound> <pitch> <volume>", joined with ";".
        sounds: "textListLiteral",
        notes: "textLiteral",
      },
    },
  },
});

/** The definition of a score: that of a song, whose tempo has to fit the game tick. */
export interface ScoreOptions extends Omit<SongOptions, "category"> {
  /** How many measures at the beginning are an introduction: played once, and left out when the score repeats. 0 by default. */
  intro?: number;
  /** The client volume slider, "music" by default. */
  category?: SongOptions["category"];
  /**
   * Whether the game's own background music is stopped while the score
   * plays. By default true in the category "music", false in the others.
   */
  hushMusic?: boolean;
}

/** How a score fits the game tick, known when the script is built. */
export interface ScoreTiming {
  /** The number of measures, the introduction included. */
  readonly bars: number;
  /** How many of them are the introduction. */
  readonly intro: number;
  readonly barTicks: number;
  readonly barSeconds: number;
  /** The largest distance between a note's written time and its tick. */
  readonly maxErrorMs: number;
  /** How many notes fell on the same tick as an earlier note of their track that is written before them. */
  readonly mergedNotes: number;
}

/** How a score begins. */
export interface PlayScoreOptions {
  /**
   * The measure to begin with, counted from 0 (the default). Or another
   * score that the player is hearing: this one begins in the same measure
   * as the other has reached, so that variations of one piece stay in step.
   */
  from?: NumArg | Score;
  /** Over how many measures it becomes loud. 0 by default: at once. */
  fadeIn?: NumArg;
  /** How many more measures to wait after the next bar line. 0 by default. */
  delay?: NumArg;
}

/** How a score ends. Notes already sounding always ring out. */
export type StopScoreOptions =
  /** From the next bar line on, over this many measures (0, the default: there at once). */
  | { fadeOut?: NumArg; now?: undefined }
  /** Without waiting for the bar line. */
  | { now: true; fadeOut?: undefined };

/** A score defined by defineScore. */
export interface Score {
  readonly id: string;
  /** Put this in exactly one `script(...)`. */
  readonly definition: TopLevel;
  /** The notes of one pass, each on its tick: for a preview or a check. */
  readonly notes: readonly SongNote[];
  readonly timing: ScoreTiming;
  /**
   * Play the score to one player, over and over, until it is stopped. It
   * begins on the next bar line of what the player is hearing, or at once in
   * silence. One that is still fading out becomes loud again instead.
   */
  play(player: PlayerExprInput, options?: PlayScoreOptions): Stmt;
  /** Stop the score for the player. */
  stop(player: PlayerExprInput, options?: StopScoreOptions): Stmt;
  /** The measure the player is hearing (or about to hear), counted from 0; no value while it does not play. */
  bar(player: PlayerExprInput): NumExpr;
}

/**
 * Set how loud the scores, background music included, are for one player
 * (ENGINE-ONLY): the volume of every note is multiplied by it. It is
 * brought into 0 to 1; 1 is the default, and at 0 nothing is sent while the
 * music goes on. It counts from the next note, and lasts until the player
 * leaves. A value that is no number changes nothing.
 */
export function setScoreVolume(player: PlayerExprInput, volume: NumArg): Stmt {
  return scores.setScoreVolume({ player, volume });
}

/** A plain number of measures: whole where the score has to stay on the bar line. */
function measures<T extends NumArg | undefined>(value: T, what: string, whole: boolean): T {
  if (
    typeof value === "number" &&
    !(value >= 0 && (whole ? Number.isSafeInteger(value) : Number.isFinite(value)))
  ) {
    throw new RangeError(
      `${what} must be ${whole ? "a whole number" : "a number"} of measures, 0 or more: ${String(value)}`,
    );
  }
  return value;
}

/**
 * Define a score: a piece of music the engine performs for each player on a
 * clock of its own (ENGINE-ONLY). It is written like a song, repeats by
 * itself, and can begin and end on a bar line and fade. One without tracks
 * (it needs a `length`) is silence that takes the place of music.
 *
 * ```ts
 * const calm = defineScore("calm", {
 *   bpm: 75,
 *   tracks: [{ instrument: noteBlock("harp"), part: sequence(["D4", null, "A4", "F#4"], "2n") }],
 * });
 * export default script(
 *   calm.definition,
 *   command("calm", null, [calm.play(player(), { fadeIn: 1 })]),
 *   command("quiet", null, [calm.stop(player(), { fadeOut: 2 })]),
 * );
 * ```
 */
export function defineScore(id: string, options: ScoreOptions): Score {
  if (typeof id !== "string" || !/^[a-z][a-z0-9_]*$/.test(id)) {
    throw new RangeError(
      `invalid score id: ${String(id)} (lower-case letters, digits and "_", starting with a letter)`,
    );
  }
  const { intro = 0, category = "music", hushMusic, ...song } = options;
  const fail = (message: string): never => {
    throw new RangeError(`score "${id}": ${message}`);
  };
  const { notes: written, timing: fit } = songNotes(id, { ...song, category });
  const barTicks = Math.round(fit.measureTicks);
  if (barTicks < 1 || Math.abs(fit.measureTicks - barTicks) > 1e-6) {
    fail(
      `one measure is ${String(Math.round(fit.measureTicks * 1000) / 1000)} ticks, but has to be a whole number of them ` +
        `(in 4/4: bpm 50, 60, 75, 80, 96, 100, 120, 150 and others that divide 4800)`,
    );
  }
  const bars = fit.ticks / barTicks;
  if (!Number.isInteger(bars)) fail("its length must be whole measures");
  if (!Number.isInteger(intro) || intro < 0 || intro >= bars) {
    fail(
      `intro must be a whole number of measures, fewer than the ${String(bars)} it has: ${String(intro)}`,
    );
  }
  // A note right before the end may be rounded to the end, which is the start of the next pass.
  const last = fit.ticks - 1;
  const notes = written.map((n) => (n.tick > last ? { ...n, tick: last } : n));
  const sounds: string[] = [];
  const text = notes.map((n) => {
    const sound = `${n.category} ${n.sound}`;
    if (!sounds.includes(sound)) sounds.push(sound);
    return `${String(n.tick)} ${String(sounds.indexOf(sound))} ${String(n.pitch)} ${String(n.volume)}`;
  });
  return {
    id,
    definition: scores.onDefineScore(
      {
        id,
        barTicks,
        bars,
        intro,
        category,
        hushMusic:
          hushMusic === undefined || hushMusic === (category === "music") ? undefined : hushMusic,
        sounds,
        notes: text.join(";"),
      },
      [],
    ),
    notes,
    timing: {
      bars,
      intro,
      barTicks,
      barSeconds: barTicks / 20,
      maxErrorMs: fit.maxErrorMs,
      mergedNotes: fit.mergedNotes,
    },
    play(player, { from, fadeIn, delay } = {}) {
      const other = typeof from === "object" && "definition" in from ? from : undefined;
      if (other !== undefined && (other.timing.bars !== bars || other.timing.intro !== intro)) {
        fail(`it can only begin in step with a score of the same measures, not "${other.id}"`);
      }
      const bar = other === undefined ? (from as NumArg | undefined) : undefined;
      if (typeof bar === "number" && bar >= bars) {
        fail(`it has ${String(bars)} measures, so 'from' is at most ${String(bars - 1)}`);
      }
      return scores.playScore({
        player,
        id,
        from: measures(bar, "from", true),
        follow: other?.id,
        fadeIn: measures(fadeIn, "fadeIn", false),
        delay: measures(delay, "delay", true),
      });
    },
    stop: (player, { fadeOut, now } = {}) =>
      scores.stopScore({ player, id, fadeOut: measures(fadeOut, "fadeOut", false), now }),
    bar: (player) => scores.scoreBar({ player, id }),
  };
}
