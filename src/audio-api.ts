/**
 * Audio: sound effects, instruments and songs (docs/reference.md,
 * "Sound and music"). Three layers, each built on the one below:
 *
 * 1. playSound / stopSound / stopAllSounds — the statements.
 * 2. noteBlock / sampler — note names ("C4") to a sound and a pitch.
 * 3. defineSong — tracks in Tone.js-style time notation ("4n",
 *    "0:2:0"), expanded to game ticks when the script is built.
 *
 * Only layer 1 has AST nodes of its own. An instrument builds
 * playSound statements, and a song is an ordinary function made of
 * waits and playSound statements, so both runtimes run the same
 * program. The time notation follows Tone.js's documented one; no
 * Tone.js code is used.
 */
import type {
  EntityExprInput,
  Expr,
  LocationExprInput,
  NumArg,
  PlaceExprInput,
  PlayerExprInput,
  Stmt,
  TextExprInput,
  TopLevel,
} from "./ast.js";
import type { SoundCategoryName } from "./features/audio/ast.js";
import {
  add,
  callStmt,
  defineFunction,
  deleteVar,
  equals,
  floor,
  fmt,
  greaterThan,
  ifElse,
  isSet,
  listVar,
  localVar,
  minus,
  not,
  notEquals,
  num,
  onQuit,
  param,
  player,
  plus,
  remove,
  set,
  stopIf,
  str,
  times,
  uuidOf,
  variable,
  wait,
  when,
  whileLoop,
} from "./api.js";
import { captureLoc } from "./loc.js";

function withLoc(node: Stmt): Stmt {
  const loc = captureLoc();
  if (loc !== undefined) node.loc = loc;
  return node;
}

// ---------------------------------------------------------------------------
// Layer 1: sound effects
// ---------------------------------------------------------------------------

const SOUND_CATEGORIES: ReadonlySet<string> = new Set<SoundCategoryName>([
  "master",
  "music",
  "record",
  "weather",
  "block",
  "hostile",
  "neutral",
  "player",
  "ambient",
  "voice",
]);

/** The pitch range the client plays; a pitch outside it sounds like the nearest end. */
const MIN_PITCH = 0.5;
const MAX_PITCH = 2;

/** The optional settings of playSound. */
export interface PlaySoundOptions {
  /** Loudness, 1 by default. Above 1 it is not louder but carries further (16 blocks per 1). */
  volume?: NumArg;
  /** Playback speed, 1 by default: 2 is an octave up, 0.5 an octave down. A plain number must be within 0.5–2. */
  pitch?: NumArg;
  /** The client volume slider the sound belongs to, "master" by default. */
  category?: SoundCategoryName;
  /** Who hears it: one player, or a list variable of players. Everybody in range by default. */
  to?: PlayerExprInput;
}

/** The optional settings of stopSound and stopAllSounds. */
export interface StopSoundOptions {
  category?: SoundCategoryName;
}

/** `path` or `namespace:path`; anything else is not a resource key and could never play. */
const SOUND_NAME = /^(?=[a-z0-9])(?:[a-z0-9_.-]+:)?[a-z0-9_./-]+$/i;

function requireSoundName(name: string): string {
  if (typeof name !== "string" || !SOUND_NAME.test(name.trim())) {
    throw new RangeError(`invalid sound name: ${String(name)}`);
  }
  return name.trim();
}

function requireCategory(category: SoundCategoryName): SoundCategoryName {
  if (!SOUND_CATEGORIES.has(category)) {
    throw new RangeError(
      `invalid sound category: ${String(category)} (one of ${[...SOUND_CATEGORIES].join(", ")})`,
    );
  }
  return category;
}

function volumeExpr(volume: NumArg): Expr {
  if (typeof volume !== "number") return volume;
  if (!Number.isFinite(volume) || volume < 0) {
    throw new RangeError(`sound volume must be 0 or more: ${String(volume)}`);
  }
  return num(volume);
}

function pitchExpr(pitch: NumArg): Expr {
  if (typeof pitch !== "number") return pitch;
  if (!(pitch >= MIN_PITCH && pitch <= MAX_PITCH)) {
    throw new RangeError(
      `sound pitch must be within ${String(MIN_PITCH)}–${String(MAX_PITCH)}: ${String(pitch)}`,
    );
  }
  return num(pitch);
}

/**
 * Construct a play-sound statement (`play sound "<name>" [in <c>
 * category] [with volume <v>] [with pitch <p>] at <at> [to <players>]`).
 * The name is a registry sound or one a resource pack adds. At a
 * location or a block the sound stays there; at an entity it follows it.
 */
export function playSound(name: string, at: PlaceExprInput, options: PlaySoundOptions = {}): Stmt {
  return withLoc({
    kind: "playSound",
    name: requireSoundName(name),
    at,
    ...(options.volume !== undefined ? { volume: volumeExpr(options.volume) } : {}),
    ...(options.pitch !== undefined ? { pitch: pitchExpr(options.pitch) } : {}),
    ...(options.category !== undefined ? { category: requireCategory(options.category) } : {}),
    ...(options.to !== undefined ? { to: options.to } : {}),
  });
}

/**
 * Construct a stop-sound statement: cut every playing instance of the
 * sound for the player(s). It stops only sounds of its category
 * ("master" when omitted, like playSound), so pass the category the
 * sound was played with.
 */
export function stopSound(
  name: string,
  target: PlayerExprInput,
  options: StopSoundOptions = {},
): Stmt {
  return withLoc({
    kind: "stopSound",
    name: requireSoundName(name),
    target,
    ...(options.category !== undefined ? { category: requireCategory(options.category) } : {}),
  });
}

/** Construct a stop-all-sounds statement: cut every sound (of one category, when given) for the player(s). */
export function stopAllSounds(target: PlayerExprInput, options: StopSoundOptions = {}): Stmt {
  return withLoc({
    kind: "stopSound",
    target,
    ...(options.category !== undefined ? { category: requireCategory(options.category) } : {}),
  });
}

// ---------------------------------------------------------------------------
// Layer 2: instruments
// ---------------------------------------------------------------------------

type NoteLetter = "A" | "B" | "C" | "D" | "E" | "F" | "G";
type Octave = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9";

/** A note in scientific pitch notation, as in Tone.js: "C4", "F#3", "Bb5". */
export type NoteName = `${NoteLetter}${"" | "#" | "b"}${Octave}`;

/** What an instrument plays: a note name, a MIDI note number (60 is C4), or "x" for the recorded sound as it is (drums, sound effects). */
export type NoteInput = NoteName | number | "x";

/** A sound and the pitch to play it at. */
export interface PitchedSound {
  sound: string;
  pitch: number;
}

/** Where a sound goes: only to one player (`to`, optionally from a fixed place), or to everybody around a place. */
export type SoundTarget =
  | { to: PlayerExprInput; at?: PlaceExprInput }
  | { to?: undefined; at: PlaceExprInput };

/** The settings of Instrument.triggerAttack. */
export type TriggerOptions = SoundTarget & {
  volume?: NumArg;
  category?: SoundCategoryName;
};

/** An instrument: a mapping from note names to a sound and its pitch. */
export interface Instrument {
  /** The instrument's name in error messages. */
  readonly name: string;
  /** The sound and pitch of a note. Throws a RangeError for a note the instrument cannot reach. */
  resolve(note: NoteInput): PitchedSound;
  /** Play one note now. There is no release: the sound rings out by itself (or is cut with stopSound). */
  triggerAttack(note: NoteInput, options: TriggerOptions): Stmt;
  /** Play a chord now: one statement per note. */
  triggerAttack(notes: readonly NoteInput[], options: TriggerOptions): Stmt[];
}

const SEMITONE: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const PITCH_CLASS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/** The MIDI number of a note (C4 = 60). */
function midiOf(note: string | number): number {
  if (typeof note === "number") {
    if (Number.isInteger(note) && note >= 0 && note <= 127) return note;
    throw new RangeError(`invalid MIDI note number: ${String(note)} (a whole number, 0–127)`);
  }
  const m = /^([A-G])([#b]?)([0-9])$/.exec(note);
  if (m === null) {
    throw new RangeError(`invalid note name: ${String(note)} (write "C4", "F#3" or "Bb5")`);
  }
  const accidental = m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + (SEMITONE[m[1] as string] as number) + accidental;
}

function noteOf(midi: number): string {
  return `${PITCH_CLASS[((midi % 12) + 12) % 12] as string}${String(Math.floor(midi / 12) - 1)}`;
}

/** The note each note-block sound has at pitch 1 (docs/reference.md records how they were checked). */
const NOTE_BLOCK_BASE = {
  harp: "F#4",
  bass: "F#2",
  bell: "F#6",
  flute: "F#5",
  chime: "F#6",
  guitar: "F#3",
  xylophone: "F#6",
  iron_xylophone: "F#4",
  cow_bell: "F#5",
  didgeridoo: "F#2",
  bit: "F#4",
  banjo: "F#4",
  pling: "F#4",
  // Drums have no definite pitch. As on a note block, 12 uses
  // (F#4 on the harp) is the recorded sound.
  basedrum: "F#4",
  snare: "F#4",
  hat: "F#4",
} as const satisfies Record<string, NoteName>;

/** A note-block instrument, by the name in its sound (`block.note_block.<name>`). */
export type NoteBlockName = keyof typeof NOTE_BLOCK_BASE;

/** Whether an octave up or down reaches from one MIDI number to the other. */
const reaches = (base: number, midi: number): boolean => Math.abs(midi - base) <= 12;

function makeInstrument(
  name: string,
  samples: readonly { base: number; sound: string }[],
  category: SoundCategoryName | undefined,
): Instrument {
  const resolve = (note: NoteInput): PitchedSound => {
    if (note === "x") return { sound: (samples[0] as { sound: string }).sound, pitch: 1 };
    const midi = midiOf(note);
    let best: { base: number; sound: string } | undefined;
    for (const s of samples) {
      if (!reaches(s.base, midi)) continue;
      if (best === undefined || Math.abs(midi - s.base) < Math.abs(midi - best.base)) best = s;
    }
    if (best === undefined) {
      const ranges = samples.map((s) => `${noteOf(s.base - 12)}–${noteOf(s.base + 12)}`).join(", ");
      const others = Object.entries(NOTE_BLOCK_BASE)
        .filter(([n, base]) => !DRUMS.has(n) && reaches(midiOf(base), midi))
        .map(([n]) => n);
      throw new RangeError(
        `${name} cannot play ${typeof note === "number" ? `${noteOf(note)} (MIDI ${String(note)})` : note}: it covers ${ranges} (pitch 0.5–2)` +
          (others.length > 0 ? `; note blocks that can: ${others.join(", ")}` : ""),
      );
    }
    const pitch = 2 ** ((midi - best.base) / 12);
    return { sound: best.sound, pitch: Math.round(pitch * 1e6) / 1e6 };
  };
  const one = (note: NoteInput, options: TriggerOptions): Stmt => {
    const { sound, pitch } = resolve(note);
    if (options.at === undefined && options.to !== undefined && isList(options.to)) {
      throw new RangeError(`${name}: a list of players in 'to' needs a place in 'at'`);
    }
    const at = options.at ?? options.to;
    if (at === undefined) throw new Error(`${name}: triggerAttack needs 'to' or 'at'`);
    const chosen = options.category ?? category;
    return playSound(sound, at, {
      ...(options.volume !== undefined ? { volume: options.volume } : {}),
      pitch,
      ...(chosen !== undefined ? { category: chosen } : {}),
      ...(options.to !== undefined ? { to: options.to } : {}),
    });
  };
  function triggerAttack(note: NoteInput, options: TriggerOptions): Stmt;
  function triggerAttack(notes: readonly NoteInput[], options: TriggerOptions): Stmt[];
  function triggerAttack(
    note: NoteInput | readonly NoteInput[],
    options: TriggerOptions,
  ): Stmt | Stmt[] {
    return typeof note === "object" ? note.map((n) => one(n, options)) : one(note, options);
  }
  return { name, resolve, triggerAttack };
}

/** True for a whole-list variable, which the types let through where one value belongs. */
const isList = (e: Expr): boolean => e.kind === "variableList" || e.kind === "localVariableList";

const DRUMS: ReadonlySet<string> = new Set(["basedrum", "snare", "hat"]);

/**
 * A note-block instrument. Each one covers two octaves, not the same
 * two: harp F#3–F#5, bass F#1–F#3, bell F#5–F#7 (docs/reference.md
 * has the table). Its sounds go to the "record" category, the
 * "Jukebox/Note Blocks" slider, as a real note block's do.
 */
export function noteBlock(name: NoteBlockName): Instrument {
  const base = (NOTE_BLOCK_BASE as Record<string, NoteName>)[name];
  if (base === undefined) {
    throw new RangeError(
      `invalid note block instrument: ${String(name)} (one of ${Object.keys(NOTE_BLOCK_BASE).join(", ")})`,
    );
  }
  return makeInstrument(
    `noteBlock("${name}")`,
    [{ base: midiOf(base), sound: `block.note_block.${name}` }],
    "record",
  );
}

/**
 * An instrument made of any playsound sound: `sampler("entity.cat.ambient",
 * "A4")` says that the sound is heard as A4 at pitch 1, which gives
 * A3–A5. Several samples, `sampler({ "F#2": "...", "F#4": "..." })`,
 * cover more: each note uses the sample nearest to it (the first
 * written one on a tie).
 */
export function sampler(sound: string, baseNote: NoteName): Instrument;
export function sampler(samples: Readonly<Partial<Record<NoteName, string>>>): Instrument;
export function sampler(
  first: string | Readonly<Partial<Record<NoteName, string>>>,
  baseNote?: NoteName,
): Instrument {
  if (typeof first === "string") {
    if (baseNote === undefined) throw new RangeError(`sampler("${first}") needs its base note`);
    const sound = requireSoundName(first);
    return makeInstrument(`sampler("${sound}")`, [{ base: midiOf(baseNote), sound }], undefined);
  }
  const samples = Object.entries(first).map(([note, sound]) => ({
    base: midiOf(note),
    sound: requireSoundName(sound as string),
  }));
  if (samples.length === 0) throw new RangeError("sampler needs at least one sample");
  return makeInstrument(`sampler(${Object.keys(first).join(", ")})`, samples, undefined);
}

// ---------------------------------------------------------------------------
// Layer 3: songs
// ---------------------------------------------------------------------------

/**
 * A musical time or duration in the Tone.js notation:
 * - "4n" a quarter note, "8n" an eighth, "4n." dotted, "8t" a triplet eighth
 * - "1m" one measure
 * - "0:2:0" bars:quarters:sixteenths ("0:2" may leave the sixteenths out)
 * - a number: seconds
 */
export type NoteTime =
  | `${number}n`
  | `${number}n.`
  | `${number}t`
  | `${number}m`
  | `${number}:${number}`
  | `${number}:${number}:${number}`
  | number;

interface Clock {
  bpm: number;
  quartersPerMeasure: number;
}

/** Tolerance for "the same time" when times are computed in floating point. */
const EPSILON = 1e-6;

/** A time in quarter notes. */
function toQuarters(time: NoteTime, clock: Clock): number {
  if (typeof time === "number") {
    if (!Number.isFinite(time) || time < 0) {
      throw new RangeError(`invalid time: ${String(time)} (seconds, 0 or more)`);
    }
    return (time * clock.bpm) / 60;
  }
  const note = /^([1-9]\d*)(n\.?|t)$/.exec(time);
  if (note !== null) {
    const plain = 4 / Number(note[1]);
    return note[2] === "t" ? (plain * 2) / 3 : note[2] === "n." ? plain * 1.5 : plain;
  }
  const measures = /^(\d+(?:\.\d+)?)m$/.exec(time);
  if (measures !== null) return Number(measures[1]) * clock.quartersPerMeasure;
  const position = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)(?::(\d+(?:\.\d+)?))?$/.exec(time);
  if (position !== null) {
    return (
      Number(position[1]) * clock.quartersPerMeasure +
      Number(position[2]) +
      Number(position[3] ?? 0) / 4
    );
  }
  throw new RangeError(
    `invalid time: ${String(time)} (write "4n", "4n.", "8t", "1m", "0:2:0" or seconds as a number)`,
  );
}

function toPositiveQuarters(time: NoteTime, clock: Clock, what: string): number {
  const q = toQuarters(time, clock);
  if (q <= EPSILON) throw new RangeError(`${what} must be longer than 0: ${String(time)}`);
  return q;
}

/** A note with its settings. */
export interface NoteEvent {
  /** One note, or several for a chord. */
  note: NoteInput | readonly NoteInput[];
  /** How long the note is held. It only decides where the content ends: sounds ring out and are not cut. */
  duration?: NoteTime;
  /** Loudness within the track, 0–1 (1 by default). */
  velocity?: number;
}

/** A note at a time from the start of its part. */
export interface PartEvent extends NoteEvent {
  time: NoteTime;
}

/** Several notes in one sequence step (an array there subdivides the step). */
export interface Chord {
  readonly chord: readonly NoteInput[];
}

/** A chord for a sequence step: `chord("C4", "E4", "G4")`. */
export function chord(...notes: NoteInput[]): Chord {
  if (notes.length === 0) throw new RangeError("chord needs at least one note");
  return { chord: notes };
}

/** One step of a sequence: a note, a chord, a rest (null), or an array that divides the step evenly. */
export type SequenceStep = NoteInput | Chord | NoteEvent | null | readonly SequenceStep[];

/** When a part starts and how often it repeats. */
export interface PartOptions {
  /** When the part starts in the song, 0 by default. */
  start?: NoteTime;
  /** How many times it plays, or true to repeat until the song ends. Once by default. */
  loop?: number | true;
}

interface PlannedNote {
  /** Quarter notes from the part's start. */
  at: number;
  held: number;
  notes: readonly NoteInput[];
  velocity: number;
}

/** Notes in time, not yet tied to an instrument. Made by part, sequence and noteLoop. */
export interface Part {
  readonly plan: (clock: Clock) => { notes: PlannedNote[]; period: number };
  readonly start: NoteTime;
  readonly loop: number | true;
}

function makePart(plan: Part["plan"], options: PartOptions): Part {
  const loop = options.loop ?? 1;
  if (loop !== true && (!Number.isInteger(loop) || loop < 1)) {
    throw new RangeError(`loop must be true or a positive integer: ${String(loop)}`);
  }
  return { plan, start: options.start ?? 0, loop };
}

function planNote(at: number, event: NoteEvent, clock: Clock): PlannedNote {
  const velocity = event.velocity ?? 1;
  if (!(velocity >= 0 && velocity <= 1)) {
    throw new RangeError(`velocity must be within 0–1: ${String(velocity)}`);
  }
  const notes = typeof event.note === "object" ? event.note : [event.note];
  if (notes.length === 0) throw new RangeError("a chord needs at least one note (a rest is null)");
  return {
    at,
    held: event.duration === undefined ? 0 : toQuarters(event.duration, clock),
    notes,
    velocity,
  };
}

/** The first bar line at or after every note's end, and after every note's start. */
function wholeMeasures(notes: readonly PlannedNote[], clock: Clock): number {
  let measures = 1;
  for (const n of notes) {
    measures = Math.max(
      measures,
      Math.ceil((n.at + n.held) / clock.quartersPerMeasure - EPSILON),
      Math.floor(n.at / clock.quartersPerMeasure + EPSILON) + 1,
    );
  }
  return measures * clock.quartersPerMeasure;
}

/**
 * Notes at written times, like Tone.Part: `[time, note]` pairs or
 * `{ time, note, duration, velocity }`. One pass lasts `loopEnd`, by
 * default the whole measures the notes fill.
 */
export function part(
  events: readonly (PartEvent | readonly [NoteTime, NoteInput | readonly NoteInput[]])[],
  options: PartOptions & { loopEnd?: NoteTime } = {},
): Part {
  return makePart((clock) => {
    const notes = events.map((e) => {
      const event: PartEvent = "time" in e ? e : { time: e[0], note: e[1] };
      return planNote(toQuarters(event.time, clock), event, clock);
    });
    if (options.loopEnd === undefined) return { notes, period: wholeMeasures(notes, clock) };
    const period = toPositiveQuarters(options.loopEnd, clock, "loopEnd");
    const late = notes.find((n) => n.at > period - EPSILON);
    if (late !== undefined) {
      throw new RangeError(
        `part: note ${late.notes.join("+")} starts at or after loopEnd ${String(options.loopEnd)}`,
      );
    }
    return { notes, period };
  }, options);
}

/**
 * Notes at an even spacing, like Tone.Sequence: each step lasts
 * `subdivision`, null is a rest, and an array divides its step.
 */
export function sequence(
  steps: readonly SequenceStep[],
  subdivision: NoteTime,
  options: PartOptions = {},
): Part {
  if (steps.length === 0) throw new RangeError("sequence needs at least one step");
  return makePart((clock) => {
    const notes: PlannedNote[] = [];
    const place = (list: readonly SequenceStep[], at: number, step: number): void => {
      list.forEach((s, i) => {
        const time = at + i * step;
        if (s === null) return;
        if (typeof s !== "object") notes.push(planNote(time, { note: s }, clock));
        else if ("chord" in s) notes.push(planNote(time, { note: s.chord }, clock));
        else if ("note" in s) notes.push(planNote(time, s, clock));
        else place(s, time, step / s.length);
      });
    };
    const step = toPositiveQuarters(subdivision, clock, "subdivision");
    place(steps, 0, step);
    return { notes, period: steps.length * step };
  }, options);
}

/** The same note at every interval, like Tone.Loop: until the song ends, or `loop` times. */
export function noteLoop(
  note: NoteInput | Chord | NoteEvent,
  interval: NoteTime,
  options: PartOptions = {},
): Part {
  return sequence([note], interval, { loop: true, ...options });
}

/** One instrument playing its parts. */
export interface Track {
  instrument: Instrument;
  part: Part | readonly Part[];
  /** Loudness of the track, 1 by default; each note's velocity multiplies it. */
  volume?: number;
  /** The client volume slider, by default the song's. */
  category?: SoundCategoryName;
}

/** The definition of a song. */
export interface SongOptions {
  /** Quarter notes per minute, 120 by default. */
  bpm?: number;
  /** Quarter notes per measure (4 by default), or [beats, beat value]: [6, 8] is six eighths. */
  timeSignature?: number | readonly [number, number];
  /** Where the song ends (and a loop starts over). By default the whole measures its tracks fill. */
  length?: NoteTime;
  /** The client volume slider, "record" (Jukebox/Note Blocks) by default. */
  category?: SoundCategoryName;
  /** Refuse to build when a note would sound further than this from its written time. */
  maxErrorMs?: number;
  tracks: readonly Track[];
}

/** How the song fits the 50 ms game tick, known when the script is built. */
export interface SongTiming {
  /** The written length in seconds. */
  readonly seconds: number;
  /** The length in ticks. A fraction means loops alternate between the two whole lengths around it. */
  readonly ticks: number;
  /** The largest distance between a note's written time and its tick within one pass (25 ms at worst, except right before the end). */
  readonly maxErrorMs: number;
  /** The most a loop's start can add to that: 0 when the song is a whole number of ticks, otherwise 25. */
  readonly loopErrorMs: number;
  /** How many notes fell on the same tick as an earlier note of their track that is written before them. */
  readonly mergedNotes: number;
  /** The length of one measure in ticks; it may be a fraction. */
  readonly measureTicks: number;
}

/** One note of a song, placed on its game tick. */
export interface SongNote extends PitchedSound {
  /** Ticks from the start of the song. */
  readonly tick: number;
  readonly volume: number;
  readonly category: SoundCategoryName;
}

/** Whom a playback is for. The same target names it again in stop(). */
export type SongTarget =
  | { to: PlayerExprInput; id?: undefined }
  | { to?: undefined; id: TextExprInput | string };

/**
 * How to play a song: privately to one player (`to`; the sound
 * follows the player unless `at` fixes a place), or to everybody
 * around a place (`at`) under a name of your choice (`id`).
 */
export type SongPlayOptions = (
  | {
      to: PlayerExprInput;
      at?: LocationExprInput | EntityExprInput;
      id?: undefined;
    }
  | { to?: undefined; at: LocationExprInput | EntityExprInput; id: TextExprInput | string }
) & {
  /** How many times the song plays, or true to repeat until stopped. Once by default. */
  loop?: number | true;
};

/** A song defined by defineSong. */
export interface Song {
  /** The song's declarations. Put them in exactly one script: `script(...song.defs, ...)`. */
  readonly defs: readonly TopLevel[];
  readonly timing: SongTiming;
  /** Start a playback. The trigger goes on at once. A playback of this song with the same target starts over. */
  play(options: SongPlayOptions): Stmt;
  /** Stop the playback of this song for the target. Notes already sounding ring out. */
  stop(target: SongTarget): Stmt;
  /** Stop every playback of this song. */
  stopAll(): Stmt;
}

const SERIAL_VARIABLE = "skts_song_serial";

/** Number of ticks a rounded time falls on. */
const roundTicks = (ticks: number): number => Math.floor(ticks + 0.5 + EPSILON);

function measureLength(signature: number | readonly [number, number]): number {
  const quarters =
    typeof signature === "number" ? signature : (signature[0] * 4) / (signature[1] as number);
  if (!Number.isFinite(quarters) || quarters <= 0) {
    throw new RangeError(`invalid time signature: ${String(signature)}`);
  }
  return quarters;
}

/**
 * The notes of a song as plain data, each on its tick: what defineSong
 * plays. For a player of your own, a check or a rendering to a file. They
 * come in the order of time, those of one tick in the order of the tracks.
 */
export function songNotes(
  name: string,
  options: SongOptions,
): { notes: readonly SongNote[]; timing: SongTiming } {
  const bpm = options.bpm ?? 120;
  if (!Number.isFinite(bpm) || bpm <= 0) {
    throw new RangeError(`song "${name}": bpm must be more than 0: ${String(bpm)}`);
  }
  const clock: Clock = { bpm, quartersPerMeasure: measureLength(options.timeSignature ?? 4) };
  const ticksPerQuarter = 1200 / bpm;

  const inTrack = <T>(index: number, run: () => T): T => {
    try {
      return run();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      throw new RangeError(`song "${name}" track ${String(index + 1)}: ${message}`, { cause: e });
    }
  };
  const planned = options.tracks.flatMap((track, index) =>
    inTrack(index, () =>
      ("plan" in track.part ? [track.part] : track.part).map((p) => ({
        track,
        index,
        loop: p.loop,
        start: toQuarters(p.start, clock),
        ...p.plan(clock),
      })),
    ),
  );

  let length: number;
  if (options.length !== undefined) {
    length = toPositiveQuarters(options.length, clock, `song "${name}": length`);
  } else {
    const ends = planned.flatMap((p) => (p.loop === true ? [] : [p.start + p.period * p.loop]));
    if (ends.length === 0) {
      throw new RangeError(
        `song "${name}": give a length, because no part ends by itself (loop: true)`,
      );
    }
    const measures = Math.max(...ends) / clock.quartersPerMeasure;
    length = Math.ceil(measures - EPSILON) * clock.quartersPerMeasure;
  }
  const exactTicks = length * ticksPerQuarter;
  const ticks =
    Math.abs(exactTicks - Math.round(exactTicks)) < EPSILON ? Math.round(exactTicks) : exactTicks;
  // A loop may start over after this many ticks, so no note is later.
  const lastTick = Math.floor(ticks);
  if (lastTick < 1) throw new RangeError(`song "${name}" is shorter than one tick (50 ms)`);

  const notes: SongNote[] = [];
  let maxError = 0;
  let mergedNotes = 0;
  options.tracks.forEach((track, index) => {
    inTrack(index, () => {
      const trackVolume = track.volume ?? 1;
      volumeExpr(trackVolume); // refuses a bad volume here, where the error names the track
      const category = requireCategory(track.category ?? options.category ?? "record");
      const written: { exact: number; tick: number }[] = [];
      for (const p of planned.filter((x) => x.index === index)) {
        for (let pass = 0; p.loop === true || pass < p.loop; pass++) {
          const passStart = p.start + pass * p.period;
          if (p.loop === true && passStart > length - EPSILON) break;
          for (const n of p.notes) {
            const at = passStart + n.at;
            if (at > length - EPSILON) {
              if (p.loop === true) continue;
              throw new RangeError(`note ${n.notes.join("+")} starts at or after the song's end`);
            }
            const exact = at * ticksPerQuarter;
            const tick = Math.min(roundTicks(exact), lastTick);
            maxError = Math.max(maxError, Math.abs(tick - exact));
            written.push({ exact, tick });
            for (const note of n.notes) {
              const volume = Math.round(trackVolume * n.velocity * 1e4) / 1e4;
              notes.push({ tick, ...track.instrument.resolve(note), volume, category });
            }
          }
        }
      }
      written.sort((a, b) => a.exact - b.exact);
      written.forEach((n, i) => {
        const before = written[i - 1];
        if (before !== undefined && before.tick === n.tick && n.exact - before.exact > EPSILON) {
          mergedNotes++;
        }
      });
    });
  });
  notes.sort((a, b) => a.tick - b.tick); // stable: the tracks keep their order

  const maxErrorMs = Math.round(maxError * 50 * 1000) / 1000;
  if (options.maxErrorMs !== undefined && maxErrorMs > options.maxErrorMs) {
    throw new RangeError(
      `song "${name}": a note would sound ${String(maxErrorMs)} ms off its written time (limit ${String(options.maxErrorMs)} ms); ` +
        `one quarter note is ${String(Math.round(ticksPerQuarter * 1000) / 1000)} ticks at bpm ${String(bpm)}`,
    );
  }
  return {
    notes,
    timing: {
      seconds: (length * 60) / bpm,
      ticks,
      maxErrorMs,
      loopErrorMs: ticks === lastTick ? 0 : 25,
      mergedNotes,
      measureTicks: clock.quartersPerMeasure * ticksPerQuarter,
    },
  };
}

/**
 * Define a song. Its notes are placed on game ticks when the script
 * is built: every note's own time is rounded, never the gaps between
 * notes, so rounding does not add up. Any number of playbacks, of the
 * same song or others, can run at once.
 *
 * ```ts
 * const scale = defineSong("scale", {
 *   bpm: 150,
 *   tracks: [{ instrument: noteBlock("harp"), part: sequence(["C4", "D4", "E4", null], "8n") }],
 * });
 * export default script(
 *   ...scale.defs,
 *   command("scale", null, [scale.play({ to: player(), loop: 2 })]),
 *   command("quiet", null, [scale.stop({ to: player() })]),
 * );
 * ```
 */
export function defineSong(name: string, options: SongOptions): Song {
  if (typeof name !== "string" || !/^[a-z][a-z0-9_]*$/.test(name)) {
    throw new RangeError(
      `invalid song name: ${String(name)} (lower-case letters, digits and "_", starting with a letter)`,
    );
  }
  const { notes: played, timing } = songNotes(name, options);
  if (played.length === 0) throw new RangeError(`song "${name}" has no notes`);
  const steps = new Map<number, SongNote[]>();
  for (const note of played) {
    const step = steps.get(note.tick);
    if (step === undefined) steps.set(note.tick, [note]);
    else step.push(note);
  }
  const base = `skts_song_${name}`;

  // The playback. Its token variable holds the serial number of the
  // playback that owns the target; one that finds another number (a
  // newer playback) or none (stopped) after a wait ends there.
  const token = variable(base, localVar("kind"), localVar("key"));
  const me = localVar("me");
  const pass = localVar("pass");
  const left = localVar("left");
  const at = localVar("at");
  const to = localVar("to");
  const isPrivate = equals(localVar("kind"), str("to"));
  const stopIfReplaced = (): Stmt => stopIf(not(equals(token, me)));

  const passBody: Stmt[] = [];
  let now = 0;
  for (const [tick, notes] of steps) {
    if (tick > now) passBody.push(wait(tick - now, "ticks"), stopIfReplaced());
    now = tick;
    const play = (listener?: Expr): Stmt[] =>
      notes.map((n) =>
        playSound(n.sound, at, {
          ...(n.volume !== 1 ? { volume: n.volume } : {}),
          ...(n.pitch !== 1 ? { pitch: n.pitch } : {}),
          category: n.category,
          ...(listener !== undefined ? { to: listener as PlayerExprInput } : {}),
        }),
      );
    passBody.push(ifElse(isPrivate, play(to), play()));
  }
  // Wait out the pass. When the length is not a whole number of
  // ticks, pass n starts at round(n * length), so some passes get one
  // tick more; `wait` takes only a constant, hence the extra wait.
  const whole = Math.floor(timing.ticks);
  if (whole > now) passBody.push(wait(whole - now, "ticks"));
  if (timing.ticks !== whole) {
    const startOf = (n: Expr): Expr => floor(plus(times(n, num(timing.ticks)), num(0.5)));
    const thisPass = minus(startOf(plus(pass, num(1))), startOf(pass));
    passBody.push(
      set(localVar("ticks"), thisPass),
      when(greaterThan(localVar("ticks"), num(whole)), wait(1, "ticks")),
    );
  }
  passBody.push(stopIfReplaced(), add(pass, num(1)), remove(left, num(1)));

  const playback = defineFunction(
    base,
    [
      param("kind", "text"),
      param("key", "text"),
      param("left", "number"),
      param("at", "object"),
      param("to", "player"),
    ],
    null,
    [
      // Nobody to play to: silence, not a public performance.
      when(isPrivate, stopIf(not(isSet(to)))),
      add(variable(SERIAL_VARIABLE), num(1)),
      set(me, variable(SERIAL_VARIABLE)),
      set(token, me),
      set(pass, num(0)),
      whileLoop(notEquals(left, num(0)), passBody),
      deleteVar(token),
    ],
  );

  const keyOf = (target: SongTarget): [Expr, Expr] => {
    if (target.to !== undefined && isList(target.to)) {
      throw new RangeError(
        `song "${name}": 'to' takes one player; for several, call play or stop once for each (loopPlayers, loopList)`,
      );
    }
    if (target.to !== undefined) return [str("to"), uuidOf(target.to)];
    const id = target.id;
    if (typeof id !== "string") return [str("at"), id];
    if (id.trim() === "" || id.includes("::")) {
      throw new RangeError(`invalid playback id: ${JSON.stringify(id)}`);
    }
    return [str("at"), str(id)];
  };
  return {
    // A player who leaves would keep a looping playback alive forever.
    defs: [playback, onQuit([deleteVar(variable(base, str("to"), uuidOf(player())))])],
    timing,
    play(playOptions) {
      const loop = playOptions.loop ?? 1;
      if (loop !== true && (!Number.isInteger(loop) || loop < 1)) {
        throw new RangeError(
          `song "${name}": loop must be true or a positive integer: ${String(loop)}`,
        );
      }
      const [kind, key] = keyOf(playOptions);
      const place = playOptions.at ?? playOptions.to;
      if (place === undefined) throw new Error(`song "${name}": play needs 'to' or 'at'`);
      return callStmt(
        base,
        kind,
        // The key as text: a function parameter does not convert.
        fmt(key),
        num(loop === true ? -1 : loop),
        place,
        // A variable that is never set: nobody in particular.
        playOptions.to ?? localVar("skts_everybody"),
      );
    },
    stop: (target) => deleteVar(variable(base, ...keyOf(target))),
    stopAll: () => deleteVar(listVar(base)),
  };
}
