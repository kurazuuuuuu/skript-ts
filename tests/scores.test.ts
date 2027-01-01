import { describe, expect, it } from "vitest";
import {
  command,
  defineBgm,
  defineScore,
  defineSong,
  emit,
  emitIr,
  isEngineOnlyScript,
  noteBlock,
  player,
  script,
  setScoreVolume,
  sequence,
  songNotes,
  variable,
} from "../src/index.js";
import type { ScoreOptions, Stmt, TopLevel } from "../src/index.js";
import { forest, scoresScript, town } from "../examples/scores.js";

const irOf = (...body: TopLevel[]): Record<string, unknown>[] =>
  (JSON.parse(emitIr(script(...body))) as { body: Record<string, unknown>[] }).body;
const argsOf = (top: TopLevel): unknown => irOf(top)[0]?.["args"];
const stmtArgs = (stmt: Stmt): unknown =>
  (irOf(command("x", null, [stmt]))[0]?.["body"] as Record<string, unknown>[])[0]?.["args"];

const harp = noteBlock("harp");
const tracks = [{ instrument: harp, part: sequence(["F#4", "F#5"], "2n") }];
const make = (options: Partial<ScoreOptions>) => () =>
  defineScore("a", { bpm: 150, tracks, ...options });

describe("scores (engine-only)", () => {
  it("have no .sk form", () => {
    expect(isEngineOnlyScript(scoresScript)).toBe(true);
    expect(() => emit(scoresScript)).toThrow(/engine-only/);
  });

  it("carry their notes as one text", () => {
    const score = defineScore("calm", {
      bpm: 75,
      intro: 1,
      tracks: [
        { instrument: harp, volume: 0.5, part: sequence(["F#4", "F#5"], "1m") },
        { instrument: noteBlock("hat"), category: "record", part: sequence([null, "x"], "1m") },
      ],
    });
    expect(argsOf(score.definition)).toEqual({
      id: "calm",
      barTicks: 64,
      bars: 2,
      intro: 1,
      category: "music",
      sounds: ["music block.note_block.harp", "record block.note_block.hat"],
      notes: "0 0 1 0.5;64 0 2 0.5;64 1 1 1",
    });
    expect(score.timing).toEqual({
      bars: 2,
      intro: 1,
      barTicks: 64,
      barSeconds: 3.2,
      maxErrorMs: 0,
      mergedNotes: 0,
    });
    expect(score.notes[1]).toEqual({
      tick: 64,
      sound: "block.note_block.harp",
      pitch: 2,
      volume: 0.5,
      category: "music",
    });
  });

  it("may be silence", () => {
    const rest = defineScore("rest", { bpm: 75, tracks: [], length: "1m" });
    expect(argsOf(rest.definition)).toMatchObject({ bars: 1, sounds: [], notes: "" });
    expect(() => defineSong("rest", { bpm: 75, tracks: [], length: "1m" })).toThrow(/no notes/);
  });

  it("never put a note behind the last tick", () => {
    // The last note is half a tick before the end, which rounds to the end.
    const late = defineScore("late", {
      bpm: 150,
      length: "1m",
      tracks: [{ instrument: harp, part: sequence(["x"], "1n", { start: 1.58 }) }],
    });
    expect(late.notes.map((n) => n.tick)).toEqual([31]);
  });

  it("begin and end as told", () => {
    expect(stmtArgs(town.play(player()))).toEqual({ player: { kind: "player" }, id: "town" });
    expect(stmtArgs(forest.play(player(), { from: 2, fadeIn: 0.5, delay: 1 }))).toMatchObject({
      from: { value: 2 },
      fadeIn: { value: 0.5 },
      delay: { value: 1 },
    });
    expect(stmtArgs(town.play(player(), { from: variable("bar") }))).toMatchObject({
      from: { kind: "variable" },
    });
    expect(stmtArgs(town.play(player(), { from: town }))).toMatchObject({ follow: "town" });
    expect(stmtArgs(town.stop(player(), { now: true }))).toMatchObject({ now: true });
  });

  it("refuse what cannot work", () => {
    for (const id of ["Town", "1st", "a-b", ""]) {
      expect(() => defineScore(id, { bpm: 150, tracks }), id).toThrow(RangeError);
    }
    expect(make({ bpm: 140 })).toThrow(/whole number of them/);
    expect(make({ bpm: 140, timeSignature: 7 })).not.toThrow(); // 60 ticks
    expect(make({ length: "0:6:0" })).toThrow(/whole measures/);
    expect(make({ intro: 1 })).toThrow(/intro/);
    expect(make({ intro: 0.5 })).toThrow(/intro/);
    expect(() => town.play(player(), { from: forest })).toThrow(/same measures/);
    expect(() => town.play(player(), { from: 2 })).toThrow(/at most 1/);
    expect(() => town.play(player(), { from: 0.5 })).toThrow(/whole number/);
    expect(() => town.play(player(), { fadeIn: -1 })).toThrow(/0 or more/);
    expect(() => town.stop(player(), { fadeOut: Number.NaN })).toThrow(/0 or more/);
  });
});

describe("score volume and hushMusic", () => {
  const tracks = [{ instrument: noteBlock("harp"), part: sequence(["C4"], "1m") }];
  /** The arguments of the definitions that say whether the game's music is stopped. */
  const hush = (...definitions: readonly TopLevel[]): unknown[] =>
    definitions.map((d) => (d as unknown as { args: Record<string, unknown> }).args.hushMusic);

  it("writes hushMusic only where it differs from what the category gives", () => {
    const made = (options: Partial<ScoreOptions>): TopLevel =>
      defineScore("s", { bpm: 150, tracks, ...options }).definition;
    expect(
      hush(
        made({}),
        made({ category: "record" }),
        made({ hushMusic: true }),
        made({ category: "record", hushMusic: false }),
      ),
    ).toEqual([undefined, undefined, undefined, undefined]);
    expect(hush(made({ hushMusic: false }), made({ category: "record", hushMusic: true }))).toEqual(
      [false, true],
    );
  });

  it("has defineBgm stop the game's music unless told not to", () => {
    const made = (name: string, options: { category?: "record"; hushMusic?: boolean }) =>
      defineBgm(name, { bpm: 150, scenes: { tune: { tracks } }, ...options }).definitions.filter(
        (d) => (d as unknown as { args?: { notes?: string } }).args?.notes !== undefined,
      );
    for (const [options, expected] of [
      [{}, undefined],
      [{ category: "record" }, true],
      [{ category: "record", hushMusic: false }, undefined],
      [{ hushMusic: false }, false],
    ] as const) {
      const written = hush(...made("b", options));
      expect(written.length).toBeGreaterThan(0);
      expect(written.every((value) => value === expected)).toBe(true);
    }
  });

  it("the .sk emitter refuses setScoreVolume", () => {
    expect(() => emit(script(command("x", null, [setScoreVolume(player(), 0.5)])))).toThrow(
      /engine-only/,
    );
  });
});

describe("songNotes", () => {
  it("gives the notes in the order of time, then of the tracks", () => {
    const { notes, timing } = songNotes("x", {
      bpm: 150,
      tracks: [
        { instrument: harp, part: sequence(["F#4", "F#5"], "2n") },
        { instrument: noteBlock("bass"), volume: 0.25, part: sequence(["F#2", "F#1"], "2n") },
      ],
    });
    expect(notes.map((n) => [n.tick, n.sound.slice(17), n.pitch, n.volume])).toEqual([
      [0, "harp", 1, 1],
      [0, "bass", 1, 0.25],
      [16, "harp", 2, 1],
      [16, "bass", 0.5, 0.25],
    ]);
    expect(timing.measureTicks).toBe(32);
  });
});
