import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  capabilitiesOf,
  chord,
  command,
  defineSong,
  emit,
  isEngineOnlyScript,
  listVar,
  localVar,
  locationOf,
  noteBlock,
  noteLoop,
  num,
  part,
  player,
  playSound,
  sampler,
  script,
  sequence,
  stopAllSounds,
  stopSound,
  toIr,
} from "../src/index.js";
import type {
  NoteBlockName,
  NoteName,
  NoteTime,
  NumArg,
  Song,
  SongOptions,
  Stmt,
} from "../src/index.js";
import { musicScript, ode, waltz } from "../examples/music.js";

const effect = (s: Stmt): string =>
  emit(script(command("x", null, [s])))
    .split("\n")[2]
    ?.trim() ?? "";

describe("playSound / stopSound", () => {
  it("keeps the two-argument form's .sk and IR", () => {
    const s = playSound("block.note_block.pling", locationOf(player()));
    expect(effect(s)).toBe('play sound "block.note_block.pling" at location of player');
    expect(Object.keys(s).filter((k) => k !== "loc")).toEqual(["kind", "name", "at"]);
  });
  it("emits every option", () => {
    expect(
      effect(
        playSound("a.b", player(), {
          volume: 0.5,
          pitch: localVar("p"),
          category: "record",
          to: player(),
        }),
      ),
    ).toBe(
      'play sound "a.b" in record category with volume 0.5 with pitch {_p} at player to player',
    );
  });
  it("takes plain numbers and num() alike", () => {
    const options = (n: (v: number) => NumArg) => ({ volume: n(0.5), pitch: n(1.5) });
    expect(
      toIr(
        script(
          command("x", null, [
            playSound(
              "a",
              player(),
              options((v) => v),
            ),
          ]),
        ),
      ),
    ).toEqual(toIr(script(command("x", null, [playSound("a", player(), options(num))]))));
  });
  it("emits the stop forms", () => {
    expect(effect(stopSound("a.b", player()))).toBe('stop sound "a.b" for player');
    expect(effect(stopSound("a.b", player(), { category: "block" }))).toBe(
      'stop sound "a.b" in block category for player',
    );
    expect(effect(stopAllSounds(player()))).toBe("stop all sounds for player");
    expect(effect(stopAllSounds(player(), { category: "music" }))).toBe(
      "stop all sounds in music category for player",
    );
  });
  it("rejects bad literals", () => {
    const at = player();
    expect(() => playSound("a b", at)).toThrow(RangeError);
    expect(() => playSound("a:b:c", at)).toThrow(RangeError);
    expect(() => playSound("a", at, { volume: -1 })).toThrow(/volume/);
    expect(() => playSound("a", at, { pitch: 2.1 })).toThrow(/pitch/);
    expect(() => playSound("a", at, { pitch: Number.NaN })).toThrow(/pitch/);
    // @ts-expect-error not a category
    expect(() => playSound("a", at, { category: "ui" })).toThrow(/category/);
    // @ts-expect-error a location is not a listener
    playSound("a", at, { to: locationOf(player()) });
  });
});

describe("instruments", () => {
  it("shifts each note block by its own octave", () => {
    const lowest: Record<NoteBlockName, NoteName | null> = {
      harp: "F#3",
      bass: "F#1",
      bell: "F#5",
      flute: "F#4",
      chime: "F#5",
      guitar: "F#2",
      xylophone: "F#5",
      iron_xylophone: "F#3",
      cow_bell: "F#4",
      didgeridoo: "F#1",
      bit: "F#3",
      banjo: "F#3",
      pling: "F#3",
      basedrum: null,
      snare: null,
      hat: null,
    };
    for (const [name, note] of Object.entries(lowest)) {
      const instrument = noteBlock(name as NoteBlockName);
      expect(instrument.resolve("x")).toEqual({ sound: `block.note_block.${name}`, pitch: 1 });
      if (note !== null) {
        expect(instrument.resolve(note).pitch).toBe(0.5);
        const top = note.replace(/\d/, (d) => String(Number(d) + 2)) as NoteName;
        expect(instrument.resolve(top).pitch).toBe(2);
      }
    }
  });
  it("computes pitches, with sharps and flats meeting", () => {
    const harp = noteBlock("harp");
    expect(harp.resolve("C4").pitch).toBe(0.707107);
    expect(harp.resolve("A4").pitch).toBe(1.189207);
    expect(harp.resolve("Bb4")).toEqual(harp.resolve("A#4"));
    expect(harp.resolve("Cb5")).toEqual(harp.resolve("B4"));
  });
  it("takes MIDI note numbers wherever a note goes", () => {
    const harp = noteBlock("harp");
    expect(harp.resolve(60)).toEqual(harp.resolve("C4"));
    expect(harp.triggerAttack([60, 64], { to: player() })).toHaveLength(2);
    const pitches = (s: Song): number[] => perform(s).map(([, , pitch]) => pitch);
    expect(
      pitches(song({}, sequence([60, [64, chord(67, "C5")]], "4n"), part([["1m", 60]]))),
    ).toEqual(
      pitches(song({}, sequence(["C4", ["E4", chord("G4", "C5")]], "4n"), part([["1m", "C4"]]))),
    );
    expect(() => harp.resolve(40)).toThrow(/E2 \(MIDI 40\)/);
    expect(() => harp.resolve(440)).toThrow(/invalid MIDI note number/);
  });
  it("refuses notes out of range and names the instruments that reach", () => {
    expect(() => noteBlock("harp").resolve("F3")).toThrow(
      /noteBlock\("harp"\) cannot play F3: it covers F#3–F#5 .*guitar/,
    );
    expect(() => noteBlock("bass").resolve("G3")).toThrow(RangeError);
    // @ts-expect-error not a note name
    expect(() => noteBlock("harp").resolve("H4")).toThrow(/invalid note name/);
    // @ts-expect-error not an instrument
    expect(() => noteBlock("piano")).toThrow(/invalid note block instrument/);
  });
  it("plays any sound from its base note, and picks the nearest sample", () => {
    expect(sampler("entity.cat.ambient", "A4").resolve("A5")).toEqual({
      sound: "entity.cat.ambient",
      pitch: 2,
    });
    const wide = sampler({ C3: "my:low", C5: "my:high" });
    expect(wide.resolve("B3")).toEqual({ sound: "my:low", pitch: 1.887749 });
    expect(wide.resolve("C#4")).toEqual({ sound: "my:high", pitch: 0.529732 });
    expect(wide.resolve("C4")).toEqual({ sound: "my:low", pitch: 2 });
    expect(() => wide.resolve("C#6")).toThrow(/C2–C4, C4–C6/);
  });
  it("triggers one note as a statement and several as an array", () => {
    const harp = noteBlock("harp");
    expect(effect(harp.triggerAttack("F#4", { to: player() }))).toBe(
      'play sound "block.note_block.harp" in record category with pitch 1 at player to player',
    );
    expect(harp.triggerAttack(["C4", "E4"], { at: locationOf(player()) })).toHaveLength(2);
    // @ts-expect-error neither a listener nor a place
    expect(() => harp.triggerAttack("C4", {})).toThrow(/'to' or 'at'/);
  });
});

/**
 * Run a song's playback function (one pass per count in `passes`)
 * the way both runtimes do and return the tick of every sound. Only
 * the statements defineSong builds are understood.
 */
function perform(song: Song, passes = 1): [number, string, number][] {
  type Node = Record<string, any>;
  const heard: [number, string, number][] = [];
  let tick = 0;
  const locals = new Map<string, number>([["left", passes]]);
  const value = (e: Node): number => {
    switch (e["kind"]) {
      case "number":
        return e["value"] as number;
      case "localVariable":
        return locals.get(e["name"] as string) as number;
      case "variable":
        return 1;
      case "arith": {
        const [l, r] = [value(e["left"]), value(e["right"])];
        return e["op"] === "+" ? l + r : e["op"] === "-" ? l - r : l * r;
      }
      case "math":
        return Math.floor(value(e["args"][0]));
      default:
        throw new Error(`unexpected ${String(e["kind"])}`);
    }
  };
  const run = (body: Node[]): void => {
    for (const s of body) {
      if (s["kind"] === "wait") {
        expect(Number.isInteger(value(s["amount"])) && value(s["amount"]) > 0).toBe(true);
        tick += value(s["amount"]);
      } else if (s["kind"] === "playSound") {
        heard.push([tick, s["name"], s["pitch"] === undefined ? 1 : value(s["pitch"])]);
      } else if (s["kind"] === "if") {
        const cond = s["cond"] as Node;
        if (cond["kind"] === "equals") run(s["then"]);
        else if (cond["kind"] === "greaterThan" && value(cond["left"]) > value(cond["right"])) {
          run(s["then"]);
        }
      } else if (s["kind"] === "while") {
        while (locals.get("left") !== 0) run(s["body"]);
      } else if (s["variable"]?.kind === "localVariable") {
        const name = s["variable"].name as string;
        const v = value(s["value"]);
        const old = locals.get(name) ?? 0;
        locals.set(name, s["kind"] === "setVar" ? v : s["kind"] === "addVar" ? old + v : old - v);
      }
    }
  };
  run((toIr(script(...song.defs))["body"] as Node[])[0]?.["body"]);
  return heard;
}

const song = (options: Omit<SongOptions, "tracks">, ...parts: ReturnType<typeof part>[]): Song =>
  defineSong("t", { ...options, tracks: [{ instrument: noteBlock("harp"), part: parts }] });
const ticks = (s: Song, passes = 1): number[] => perform(s, passes).map(([t]) => t);

describe("songs", () => {
  it("reads the Tone.js time notation", () => {
    // bpm 60: a quarter note is 20 ticks and one second.
    const at = (time: NoteTime): number | undefined =>
      ticks(song({ bpm: 60 }, part([[time, "C4"]])))[0];
    expect(at("4n")).toBe(20);
    expect(at("8n")).toBe(10);
    expect(at("4n.")).toBe(30);
    expect(at("8t")).toBe(7);
    expect(at("1m")).toBe(80);
    expect(at("0:2:0")).toBe(40);
    expect(at("1:1:2")).toBe(110);
    expect(at("0:3")).toBe(60);
    expect(at(1.5)).toBe(30);
    // @ts-expect-error not a time
    expect(() => at("quarter")).toThrow(/invalid time/);
    expect(() => at(-1)).toThrow(/invalid time/);
  });
  it("measures follow the time signature", () => {
    const second = (timeSignature: number | readonly [number, number]): number | undefined =>
      ticks(song({ bpm: 60, timeSignature }, part([["1m", "C4"]])))[0];
    expect(second(3)).toBe(60);
    expect(second([6, 8])).toBe(60);
    expect(second([7, 8])).toBe(70);
  });
  it("divides sequence steps by nested arrays and rests on null", () => {
    const s = song(
      { bpm: 60 },
      sequence(["C4", null, ["D4", ["E4", "F4"]], chord("G4", "B4")], "4n"),
    );
    expect(ticks(s)).toEqual([0, 40, 50, 55, 60, 60]);
  });
  it("rounds each note's own time, so rounding never adds up", () => {
    // 16th triplets at bpm 137: 1.4599 ticks apart.
    const n = 480;
    const steps = Array.from({ length: n }, () => "C4" as const);
    const s = song({ bpm: 137 }, sequence(steps, "16t"));
    const step = (1200 / 137) * (1 / 6);
    ticks(s).forEach((t, i) => expect(Math.abs(t - i * step)).toBeLessThanOrEqual(0.5001));
    expect(s.timing.maxErrorMs).toBeLessThanOrEqual(25);
    expect(s.timing.maxErrorMs).toBeGreaterThan(20);
  });
  it("keeps loops of a fractional length in time", () => {
    // A pass is 25.714... ticks. Only a pass's start is rounded.
    const starts = perform(waltz, 700)
      .filter(([, name]) => name === "block.note_block.guitar")
      .map(([t]) => t);
    expect(starts).toHaveLength(700);
    starts.forEach((t, i) => expect(Math.abs(t - (i * 180) / 7)).toBeLessThanOrEqual(0.5001));
    expect(starts.slice(0, 5)).toEqual([0, 26, 51, 77, 103]);
    expect(waltz.timing).toMatchObject({ maxErrorMs: 21.429, loopErrorMs: 25, mergedNotes: 0 });
  });
  it("never schedules a note after the earliest start of the next pass", () => {
    // The last 16th rounds up past the shorter of the two pass lengths.
    const s = song({ bpm: 128, length: "0:1:1" }, sequence(Array(5).fill("C4"), "16n"));
    expect(s.timing.ticks).toBeCloseTo(11.71875);
    const heard = ticks(s, 64);
    expect(heard.every((t, i) => i === 0 || t >= (heard[i - 1] as number))).toBe(true);
    expect(heard[63 * 5]).toBe(Math.floor(63 * 11.71875 + 0.5));
  });
  it("repeats parts and fills the song with loop: true", () => {
    const s = song(
      { bpm: 60 },
      part([[0, "C4"]], { loop: 2 }),
      noteLoop("D4", "2n", { start: "4n" }),
    );
    expect(ticks(s)).toEqual([0, 20, 60, 80, 100, 140]);
    expect(s.timing).toMatchObject({ ticks: 160, seconds: 8, maxErrorMs: 0, loopErrorMs: 0 });
    expect(() => song({}, noteLoop("C4", "4n"))).toThrow(/give a length/);
    expect(ticks(song({ bpm: 60, length: "1m" }, noteLoop("C4", "2n")))).toEqual([0, 40]);
  });
  it("counts a held note into the length", () => {
    const s = song({ bpm: 60 }, part([{ time: "0:3", note: "C4", duration: "2n" }]));
    expect(s.timing.seconds).toBe(8);
  });
  it("reports and can refuse timing errors", () => {
    expect(song({ bpm: 300 }, sequence(["C4", "D4", "E4", "F4"], "32n")).timing.mergedNotes).toBe(
      1,
    );
    expect(() => song({ bpm: 140, maxErrorMs: 5 }, sequence(["C4", "D4"], "4n"))).toThrow(
      /21\.429 ms off .* 8\.571 ticks at bpm 140/,
    );
  });
  it("names the song and track of a mistake", () => {
    expect(() => song({}, sequence(["C1"], "4n"))).toThrow(
      /song "t" track 1: noteBlock\("harp"\) cannot play C1/,
    );
    expect(() => song({ length: "1m" }, part([["1m", "C4"]]))).toThrow(
      /at or after the song's end/,
    );
    expect(() => song({ bpm: 0 }, sequence(["C4"], "4n"))).toThrow(/bpm/);
    expect(() => song({}, part([{ time: 0, note: "C4", velocity: 2 }]))).toThrow(/velocity/);
    expect(() =>
      defineSong("t", {
        tracks: [{ instrument: noteBlock("harp"), volume: -1, part: sequence(["C4"], "4n") }],
      }),
    ).toThrow(/song "t" track 1: sound volume/);
    expect(() => song({}, part([]))).toThrow(/no notes/);
    expect(() => song({}, part([[0, []]]))).toThrow(/at least one note/);
    expect(() => defineSong("My Song", { tracks: [] })).toThrow(/invalid song name/);
  });
  it("targets a player or a named place", () => {
    expect(effect(ode.stop({ id: "stage" }))).toBe('delete {skts_song_ode::%"at"%::%"stage"%}');
    expect(effect(ode.stopAll())).toBe("delete {skts_song_ode::*}");
    expect(effect(ode.play({ to: player(), loop: 3 }))).toBe(
      'skts_song_ode("to", "%uuid of player%", 3, player, player)',
    );
    expect(() => ode.play({ to: player(), loop: 0 })).toThrow(/loop/);
    expect(() => ode.stop({ id: "a::b" })).toThrow(/playback id/);
    expect(() => ode.play({ to: listVar("band") })).toThrow(/one player/);
    expect(() => ode.stop({ to: listVar("band") })).toThrow(/one player/);
    expect(() => noteBlock("harp").triggerAttack("C4", { to: listVar("band") })).toThrow(/'at'/);
    // @ts-expect-error a place needs a name, or it could not be stopped
    ode.play({ at: locationOf(player()), id: undefined });
    // @ts-expect-error a private playback is named by its player
    ode.play({ to: player(), id: "x" });
  });
});

describe("examples/music.ts", () => {
  it("emits the expected .sk", () => {
    const expected = readFileSync(
      fileURLToPath(new URL("./fixtures/music.sk", import.meta.url)),
      "utf8",
    );
    expect(emit(musicScript)).toBe(expected);
  });
  it("runs under both runtimes", () => {
    expect(isEngineOnlyScript(musicScript)).toBe(false);
    expect(capabilitiesOf(musicScript)).toMatchObject({ engineOnly: false, events: ["quit"] });
  });
  it("points statements at the script, not at the library", () => {
    const [definition] = ode.defs;
    expect(definition?.loc?.file).toMatch(/examples\/music\.ts$/);
    expect(num(1)).toEqual({ kind: "number", value: 1 });
  });
});
