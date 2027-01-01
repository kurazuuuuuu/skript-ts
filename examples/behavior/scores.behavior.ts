import { defineBehavior, type BehaviorBot, type SoundPacket } from "../../src/behavior.js";

// Scores (examples/scores.ts), on the sound packets that reach the players:
// on which bar line music changes, how loud the notes of both pieces are
// meanwhile, and that nothing is ever heard twice or left over. A measure
// has 32 ticks, and the expected notes are written out by hand.

const HARP = "block.note_block.harp";
const BASS = "block.note_block.bass";
const PLING = "block.note_block.pling";
const VIBES = "block.note_block.iron_xylophone";
/** Semitones from F#, the base of all four, as the pieces repeat them. */
const TUNE: Record<string, readonly number[]> = {
  [HARP]: [-6, -2, 1, -2, -7, -4, 1, -4],
  [BASS]: [-6, -11],
  [PLING]: [1, -6, -4, -7],
};
const MEASURE = 32 * 50;

const semitones = (p: SoundPacket): number => Math.round(12 * Math.log2(p.pitch));
const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.001;
const show = (notes: readonly SoundPacket[]): string =>
  notes
    .map((p) => `${String(p.name).slice(17)}${String(semitones(p))}@${p.volume.toFixed(3)}`)
    .join(" ");

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only feature
  const bot = await t.connect("ScoreBot");
  const other = await t.connect("ScoreBot2");
  const check = (what: string, ok: boolean, notes: readonly SoundPacket[] = []): void => {
    if (!ok) throw new Error(`${what}: ${show(notes)}`);
  };
  const mark = (b: BehaviorBot = bot): number => b.soundPackets().length;
  const heard = (from: number, name?: string, b: BehaviorBot = bot): SoundPacket[] =>
    b
      .soundPackets()
      .slice(from)
      .filter((p) =>
        name === undefined ? p.name?.startsWith("block.note_block.") : p.name === name,
      );
  const waitFor = async (from: number, name: string, count: number): Promise<SoundPacket[]> => {
    const deadline = Date.now() + 20_000;
    for (;;) {
      const got = heard(from, name);
      if (got.length >= count) return got;
      check(`waiting for ${String(count)} of ${name}`, Date.now() < deadline, heard(from));
      await t.sleep(20);
    }
  };
  /** The notes of one instrument follow each other as written, none twice and none left out. */
  const unbroken = (what: string, notes: readonly SoundPacket[], name: string): void => {
    const tune = TUNE[name] as readonly number[];
    const fits = tune.some((_, start) =>
      notes.every((p, i) => semitones(p) === tune[(start + i) % tune.length]),
    );
    check(`${what}: ${name} out of order`, fits, notes);
  };

  try {
    await t.console("gamemode creative ScoreBot");
    await t.console("gamemode creative ScoreBot2");
    await t.console("tp ScoreBot 900.5 -60 900.5");
    await t.console("tp ScoreBot2 902.5 -60 900.5");
    await t.sleep(1000);

    // -- In silence: at once, from the first note, for this player only. --
    let m = mark();
    const o = mark(other);
    bot.chat("/town");
    await waitFor(m, HARP, 6);
    const first = heard(m);
    check(
      "the beginning",
      first[0]?.name === BASS && first[1]?.name === HARP && semitones(first[1]) === -6,
      first,
    );
    for (const p of first) {
      check("on the music slider", p.category === "music" && p.entityId !== null, [p]);
    }
    // The first two measures fade in, from 0.35.
    const rise = heard(m, HARP).map((p) => p.volume);
    [0, 8, 16, 24, 32, 40].forEach((tick, i) => {
      check("fading in", near(rise[i] as number, 0.8 * (0.35 + (0.65 * tick) / 64)), first);
    });
    const stops = bot.soundStops();
    check(
      "the game's own music is stopped, and nothing else",
      stops.some((s) => s.name === "music.game") &&
        stops.every((s) => s.category === "music" && s.name?.startsWith("music.") === true),
    );

    // -- Arrival times carry the hiccups of a busy machine, so a slow run is
    // measured again; a real drift would show every time. --
    await waitFor(m, HARP, 9);
    for (let attempt = 1; ; attempt++) {
      const from = mark();
      const beat = await waitFor(from, HARP, 17);
      const start = (beat[0] as SoundPacket).receivedAt;
      const off = Math.max(...beat.map((p, i) => Math.abs(p.receivedAt - start - i * 400)));
      if (off <= 45) break;
      check(`a note came ${String(off)} ms off its tick in every attempt`, attempt < 4);
    }

    // -- A variation: both in step, and what they share goes on evenly. --
    m = mark();
    const before = (await waitFor(m, HARP, 1)).length;
    bot.chat("/market");
    await waitFor(m, PLING, 6);
    const change = heard(m);
    const harp = heard(m, HARP);
    unbroken("into the market", harp, HARP);
    unbroken("into the market", heard(m, PLING), PLING);
    unbroken("into the market", heard(m, BASS), BASS);
    check(
      "the shared bass stays as loud as it was",
      heard(m, BASS).every((p) => near(p.volume, 0.5)),
      change,
    );
    const rising = heard(m, PLING).map((p) => p.volume);
    [0, 16, 32, 48, 64, 80].forEach((tick, i) => {
      const level = Math.min(1, 0.35 + (0.65 * tick) / 64);
      check("the market fades in", near(rising[i] as number, 0.6 * level), change);
    });
    const falling = harp.slice(-7).map((p) => p.volume);
    falling.forEach((volume, i) => {
      check("the town fades out", near(volume, 0.8 * (1 - (i + 1) / 8)), change);
    });
    check("the town was loud until then", near(harp.at(-8)?.volume ?? 0, 0.8), change);
    check("the command was in time", before < harp.length);
    // The market begins with a bass note: on the bar line.
    const at = change.findIndex((p) => p.name === PLING);
    check(
      "on the bar line, in the same measure",
      change[at - 2]?.name === BASS || change[at - 1]?.name === BASS,
      change,
    );
    const bassNow = change
      .slice(0, at)
      .filter((p) => p.name === BASS)
      .at(-1) as SoundPacket;
    const plingNow = semitones(change[at] as SoundPacket);
    check("in the same measure", plingNow === (semitones(bassNow) === -6 ? 1 : -4), change);

    // -- Turned back half-way: neither starts anew. --
    m = mark();
    bot.chat("/town");
    await waitFor(m, HARP, 3);
    bot.chat("/market");
    bot.chat("/market");
    await waitFor(m, PLING, 10);
    await t.sleep(MEASURE * 2);
    unbroken("turned back", heard(m, PLING), PLING);
    unbroken("turned back", heard(m, BASS), BASS);
    unbroken("turned back", heard(m, HARP), HARP);
    check("the town is gone again", heard(mark() - 6, HARP).length === 0, heard(m));
    check("the market is loud again", near(heard(m, PLING).at(-1)?.volume ?? 0, 0.6), heard(m));

    // -- One after the other, with an introduction that is not repeated. --
    m = mark();
    bot.chat("/forest");
    await waitFor(m, VIBES, 10);
    const woods = heard(m, VIBES);
    check(
      "the forest, with its introduction once",
      woods.slice(0, 10).map(semitones).join() === "-9,-6,-2,-4,-1,-6,-2,-4,-1,-6",
      woods,
    );
    check(
      "the forest begins loud",
      woods.every((p) => near(p.volume, 0.4)),
      woods,
    );
    const all = heard(m);
    const enters = all.findIndex((p) => p.name === VIBES);
    check(
      "the market is over when it begins",
      all.slice(enters).every((p) => p.name === VIBES),
      all,
    );
    check("the market faded", near(all[enters - 1]?.volume ?? 0, 0.3), all);

    // -- Ending: on the bar line, or at once. --
    bot.chat("/measure");
    await bot.waitForMessage(/^No town$/);
    bot.chat("/rest");
    await t.sleep(MEASURE + 300);
    m = mark();
    await t.sleep(MEASURE);
    check("silence after /rest", heard(m).length === 0, heard(m));
    bot.chat("/forestend");
    const end = await waitFor(m, VIBES, 3);
    check("from a measure on", end.map(semitones).join().startsWith("-4,-1,-6"), end);
    bot.chat("/cut");
    await t.sleep(300);
    m = mark();
    await t.sleep(MEASURE);
    check("silence after /cut", heard(m).length === 0, heard(m));

    // -- A reload, a far teleport and a death: it goes on. --
    bot.chat("/town");
    await waitFor(m, HARP, 9);
    bot.chat("/measure");
    await bot.waitForMessage(/^Measure [01]$/);
    m = mark();
    await waitFor(m, HARP, 2);
    await t.console("skript-ts reload");
    await waitFor(m, HARP, 12);
    await t.console("tp ScoreBot 2900.5 -60 900.5");
    await waitFor(m, HARP, 18);
    await t.console("kill ScoreBot");
    await waitFor(m, HARP, 28);
    unbroken("reload, teleport, death", heard(m, HARP), HARP);
    unbroken("reload, teleport, death", heard(m, BASS), BASS);
    check(
      "as loud as before",
      heard(m, HARP).every((p) => near(p.volume, 0.8)),
      heard(m),
    );
    check("only for who asked for it", heard(o, undefined, other).length === 0);

    // -- The volume of one player. --
    /** Say it, and collect what arrives after the server has dealt with it. */
    const after = async (command: string, b: BehaviorBot = bot): Promise<number> => {
      b.chat(command);
      await b.sync();
      return mark(b);
    };
    const loudness = async (what: string, from: number, factor: number): Promise<void> => {
      const bass = await waitFor(from, BASS, 2);
      const harp = heard(from, HARP);
      check(
        what,
        bass.every((p) => near(p.volume, 0.5 * factor)) &&
          harp.every((p) => near(p.volume, 0.8 * factor)),
        heard(from),
      );
    };
    await loudness("half", await after("/volhalf"), 0.5);
    const o2 = await after("/town", other);
    await t.sleep(MEASURE * 3);
    check(
      "the other player is not turned down",
      near(heard(o2, HARP, other).at(-1)?.volume ?? 0, 0.8),
      heard(o2, undefined, other),
    );
    other.chat("/cut");
    await loudness("no number changes nothing", await after("/volbad"), 0.5);
    // Through a change of score and a reload.
    m = await after("/market");
    await t.console("skript-ts reload");
    const halved = await waitFor(m, BASS, 5);
    check(
      "the volume outlasts a change of score and a reload",
      halved.every((p) => near(p.volume, 0.25)),
      heard(m),
    );
    for (const silent of ["/voltiny", "/volzero"]) {
      m = await after(silent);
      await t.sleep(MEASURE);
      check(`nothing is sent after ${silent}`, heard(m).length === 0, heard(m));
    }
    // The music went on meanwhile, and is heard again, clamped to 1.
    m = await after("/volfull");
    const loud = await waitFor(m, BASS, 2);
    check(
      "as loud as written again",
      loud.every((p) => near(p.volume, 0.5)),
      heard(m),
    );

    // -- Music on another slider: the game's own is stopped by choice. --
    const juke = await t.connect("ScoreBot3");
    try {
      const stopped = (from: number): boolean =>
        juke
          .soundStops()
          .slice(from)
          .some((s) => s.category === "music" && s.name === "music.game");
      let stops = juke.soundStops().length;
      const notes = mark(juke);
      juke.chat("/jukea");
      await t.waitUntil("the game's music to be stopped", () => stopped(stops), Boolean);
      await t.waitUntil("a note", () => heard(notes, undefined, juke).length, Boolean);
      check(
        "on the jukebox slider",
        heard(notes, undefined, juke).every((p) => p.category === "record"),
        heard(notes, undefined, juke),
      );
      await after("/jukestop", juke);
      await t.sleep(200);
      stops = juke.soundStops().length;
      m = await after("/jukeb", juke);
      await t.waitUntil("a note", () => heard(m, undefined, juke).length >= 2, Boolean);
      check("hushMusic: false stops nothing", juke.soundStops().length === stops);
      // One that hushes, on top of it, off and on again: each time all
      // tracks at once, not one every four ticks.
      for (const round of ["on top", "again"]) {
        stops = juke.soundStops().length;
        juke.chat("/jukea");
        await t.waitUntil(
          `all of the game's tracks to be stopped at once, ${round}`,
          () => juke.soundStops().length - stops,
          (count) => count >= 20,
          2_500,
        );
        await after("/jukeastop", juke);
        await t.sleep(200);
      }
    } finally {
      juke.disconnect();
    }
    // Left turned down, to see that leaving resets it.
    await after("/volhalf");

    // -- Leaving the server ends it. --
    bot.disconnect();
    await t.sleep(1000);
    const back = await t.connect("ScoreBot");
    try {
      await t.sleep(MEASURE * 2);
      check("nothing is left after coming back", heard(0, undefined, back).length === 0);
      // The quit handler asked for the town for everyone, the one leaving
      // included. That must not leave the old player behind: asking again
      // starts the town for the one who came back.
      back.chat("/town");
      const again = mark(back);
      const deadline = Date.now() + 15_000;
      while (heard(again, HARP, back).length === 0) {
        check(
          "the town plays after coming back",
          Date.now() < deadline,
          heard(again, undefined, back),
        );
        await t.sleep(50);
      }
      await t.sleep(MEASURE * 3);
      check(
        "the volume is 1 again after coming back",
        near(heard(again, HARP, back).at(-1)?.volume ?? 0, 0.8),
        heard(again, undefined, back),
      );
    } finally {
      back.disconnect();
    }
  } finally {
    bot.disconnect();
    other.disconnect();
  }
});
