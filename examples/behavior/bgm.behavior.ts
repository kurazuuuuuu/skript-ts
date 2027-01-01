import { defineBehavior, type SoundPacket } from "../../src/behavior.js";

// Background music by place (examples/bgm.ts), on the sound packets that
// reach a player: which scene is heard where, that it changes without a
// break and without hearing anything twice, and that a boundary, a reload
// and leaving the server do it no harm. A measure is 1.6 seconds.

const NOTE = "block.note_block.";
/** Semitones from F#, the base of all of them, as the scenes repeat them. */
const TUNE = {
  bass: [-6, -11],
  harp: [-6, -2, 1, -7],
  pling: [1, -6, -4, -7],
  iron_xylophone: [-9, -6, -2, 5],
  didgeridoo: [0, -5],
  bit: [-6, -6],
} as const;
type Voice = keyof typeof TUNE;
/** The place of each scene: a row of areas, 20 blocks each. */
const PLACE = { town: 1010, market: 1030, forest: 1050, cave: 1070, shrine: 1090 } as const;

const voiceOf = (p: SoundPacket): Voice => String(p.name).slice(NOTE.length) as Voice;
const semitones = (p: SoundPacket): number => Math.round(12 * Math.log2(p.pitch));
const show = (notes: readonly SoundPacket[]): string =>
  notes.map((p) => `${voiceOf(p)}${String(semitones(p))}@${p.volume.toFixed(2)}`).join(" ");

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only feature
  let bot = await t.connect("BgmBot");
  const mark = (): number => bot.soundPackets().length;
  const heard = (from: number, voice?: Voice): SoundPacket[] =>
    bot
      .soundPackets()
      .slice(from)
      .filter((p) => p.name?.startsWith(NOTE) && (voice === undefined || voiceOf(p) === voice));
  const check = (what: string, ok: boolean, from: number): void => {
    if (!ok) throw new Error(`${what}: ${show(heard(from))}`);
  };
  const waitFor = async (from: number, voice: Voice, count: number): Promise<SoundPacket[]> => {
    const deadline = Date.now() + 15_000;
    for (;;) {
      const got = heard(from, voice);
      if (got.length >= count) return got;
      check(`waiting for ${String(count)} of ${voice}`, Date.now() < deadline, from);
      await t.sleep(20);
    }
  };
  const go = (place: keyof typeof PLACE): Promise<unknown> =>
    t.console(`tp BgmBot ${String(PLACE[place])}.5 -60 1010.5`);
  /** Each voice goes through its tune note by note: nothing twice, nothing left out. */
  const unbroken = (what: string, from: number, ...voices: Voice[]): void => {
    for (const voice of voices) {
      const tune: readonly number[] = TUNE[voice];
      const notes = heard(from, voice);
      const fits = tune.some((_, start) =>
        notes.every((p, i) => semitones(p) === tune[(start + i) % tune.length]),
      );
      check(`${what}: ${voice} out of order`, fits && notes.length > 0, from);
    }
  };
  /** Wait until a note of the voice arrives quieter than this: a fade-out has begun. */
  const fadedBelow = async (from: number, voice: Voice, below: number): Promise<void> => {
    const deadline = Date.now() + 10_000;
    for (;;) {
      if (heard(from, voice).some((p) => p.volume < below)) return;
      check("the fade-out never came", Date.now() < deadline, from);
      await t.sleep(20);
    }
  };
  /**
   * Let `n` measures pass: the music counts ticks, so sprint them
   * instead of waiting in real time, then let the packets arrive.
   */
  const bars = async (n: number): Promise<void> => {
    await t.passTicks(n * 32);
    await t.sleep(250);
  };
  /** Only these voices, once the change is over. */
  const only = async (what: string, ...voices: Voice[]): Promise<void> => {
    await bars(1);
    const from = mark();
    await bars(1);
    const got = [...new Set(heard(from).map(voiceOf))].sort().join();
    check(`${what}: only ${voices.join()}`, got === [...voices].sort().join(), from);
  };

  try {
    await t.console("gamemode creative BgmBot");
    let m = mark();
    await go("town");
    await waitFor(m, "harp", 3);
    check("the town begins with its first note", semitones(heard(m, "harp")[0]!) === -6, m);

    // -- A variation: the bass they share never stops. --
    m = mark();
    await go("market");
    await waitFor(m, "pling", 2);
    await only("the market", "bass", "pling");
    unbroken("into the market", m, "bass", "pling");
    check(
      "the bass stays as loud",
      heard(m, "bass").every((p) => Math.abs(p.volume - 0.5) < 0.001),
      m,
    );

    // -- A neighbouring key overlaps. --
    m = mark();
    await go("forest");
    await waitFor(m, "iron_xylophone", 1);
    await only("the forest", "iron_xylophone");
    const both = heard(m);
    const enters = both.findIndex((p) => voiceOf(p) === "iron_xylophone");
    check(
      "both are heard for a moment",
      both.slice(enters + 1).some((p) => voiceOf(p) === "pling"),
      m,
    );
    unbroken("into the forest", m, "iron_xylophone");

    // -- A key far away: one after the other. --
    m = mark();
    await go("cave");
    await waitFor(m, "didgeridoo", 2);
    const after = heard(m);
    const first = after.findIndex((p) => voiceOf(p) === "didgeridoo");
    check("the forest is heard until then", first > 0, m);
    check(
      "and no more with the cave",
      after.slice(first).every((p) => voiceOf(p) === "didgeridoo"),
      m,
    );
    let told = bot.waitForMessage(/^Scene cave$/);
    bot.chat("/scene");
    await told;

    // -- On a boundary: nothing changes until the player stays. --
    await only("the cave", "didgeridoo");
    m = mark();
    for (let i = 0; i < 8; i++) {
      await go(i % 2 === 0 ? "shrine" : "cave");
      await t.passTicks(14);
    }
    await bars(1);
    check(
      "wavering at a boundary",
      heard(m).every((p) => p.volume > 0.699),
      m,
    );
    unbroken("wavering at a boundary", m, "didgeridoo");

    // -- Silence, and music again. --
    await go("shrine");
    await bars(1);
    await only("the shrine");
    m = mark();
    await go("town");
    await waitFor(m, "harp", 1);

    // -- Back from silence while the town is still fading out: it must come
    //    back from where it is, not jump to full volume. --
    m = mark();
    await go("shrine");
    await fadedBelow(m, "harp", 0.7);
    const back = mark();
    await go("town");
    await waitFor(back, "harp", 2);
    const returning = heard(back, "harp");
    check(
      "the town returns from where it was fading",
      returning[0]!.volume < 0.75 && returning[1]!.volume < 0.79,
      back,
    );
    await waitFor(back, "harp", 8);
    check("and is loud again in the end", heard(back, "harp").at(-1)!.volume > 0.79, back);

    // -- Through silence into a far key: the town tail must not sound with
    //    the cave, which is apart from it. --
    m = mark();
    await go("shrine");
    await fadedBelow(m, "harp", 0.7);
    const caveMark = mark();
    await go("cave");
    await waitFor(caveMark, "didgeridoo", 1);
    const inCave = heard(caveMark);
    const firstCave = inCave.findIndex((p) => voiceOf(p) === "didgeridoo");
    check(
      "no town notes with the cave",
      inCave.slice(firstCave).every((p) => voiceOf(p) === "didgeridoo"),
      caveMark,
    );
    await waitFor(caveMark, "didgeridoo", 3);

    // -- A fight on top of whatever place it is, until it is over. --
    bot.chat("/fight");
    await waitFor(m, "bit", 1);
    await go("market");
    await only("the fight", "bit");
    m = mark();
    bot.chat("/fightover");
    await waitFor(m, "pling", 1);
    await only("after the fight", "bass", "pling");
    unbroken("after the fight", m, "bass", "pling");

    // -- A reload in the middle of a change. --
    m = mark();
    await go("town");
    await t.passTicks(14);
    await t.console("skript-ts reload");
    await waitFor(m, "harp", 1);
    await only("after the reload", "bass", "harp");
    unbroken("over the reload", m, "bass", "harp");

    // -- Stopping: it stays away only for a player who is in no place. --
    await t.console("tp BgmBot 1210.5 -60 1010.5");
    bot.chat("/bgmstop");
    await bars(1);
    await only("outside, stopped");
    m = mark();
    await go("town");
    await waitFor(m, "harp", 2);
    await t.console("tp BgmBot 1210.5 -60 1010.5");
    await t.passTicks(24);
    bot.chat("/bgmcut");
    await t.sleep(300);
    m = mark();
    await bars(1);
    check("cut", heard(m).length === 0, m);

    // -- A variation that has to wait out a far scene just left (bgm3,
    //    fade 2, a measure of 800ms there): the scene it varies fades
    //    over the wait, so the shared bass never stops for a measure. --
    m = mark();
    bot.chat("/bgm3go x");
    await waitFor(m, "didgeridoo", 1);
    bot.chat("/bgm3go a");
    const aStart = mark();
    await waitFor(aStart, "harp", 1);
    const bassMark = mark();
    const chatAt = Date.now();
    bot.chat("/bgm3go a2");
    await waitFor(bassMark, "pling", 2);
    // The wait really was in the change: without it the variation would
    // begin at the next bar line after the settle (under 2 seconds),
    // with it only after fade + 1 measures from there (over 4 seconds).
    check(
      "the variation really waited out the far fade",
      heard(bassMark, "pling")[0]!.receivedAt - chatAt > 3000,
      bassMark,
    );
    await waitFor(bassMark, "bass", 5);
    const bassNotes = heard(bassMark, "bass");
    for (let i = 1; i < bassNotes.length; i++) {
      check(
        "the shared bass has no silent measure in the variation wait",
        bassNotes[i]!.receivedAt - bassNotes[i - 1]!.receivedAt < 1200,
        bassMark,
      );
    }
    // The shared notes do dip in the wait (documented): the old scene's
    // last bass is well under full volume, and the new scene's first
    // bass enters softly, instead of both staying level.
    const firstPlingAt = heard(bassMark, "pling")[0]!.receivedAt;
    const lastOldBass = [...bassNotes].reverse().find((note) => note.receivedAt < firstPlingAt);
    check("the shared bass dips in the wait", (lastOldBass?.volume ?? 1) < 0.3, bassMark);
    const firstNewBass = bassNotes.find((note) => note.receivedAt >= firstPlingAt - 200);
    check("and enters softly again", (firstNewBass?.volume ?? 1) < 0.25, bassMark);
    unbroken("into a2 over the wait", bassMark, "bass");
    // Its fade-out tail (bass and pling only) runs into the next
    // section, which waits on other voices.
    bot.chat("/bgm3stop");

    // -- No silent scene defined (bgm2): an unknown name is the internal
    //    silence, the game's own music stays hushed through it, and a
    //    plain stop ends it again. --
    m = mark();
    bot.chat("/bgm2go town");
    await waitFor(m, "harp", 2);
    bot.chat("/bgm2go nowhere");
    await bars(2);
    told = bot.waitForMessage(/^Scene <none>$/);
    bot.chat("/bgm2scene");
    await told;
    const hushed = bot.soundStops().length;
    await bars(1);
    check(
      "the internal silence hushes the game's own music",
      bot.soundStops().length > hushed,
      mark(),
    );
    bot.chat("/bgm2stop");
    await bars(3);
    const unhushed = bot.soundStops().length;
    await bars(1);
    check("stop ends the internal silence", bot.soundStops().length === unhushed, mark());

    // -- Leaving forgets everything; coming back plays it once. --
    await go("town");
    await waitFor(m, "harp", 1);
    bot.disconnect();
    await t.sleep(1000);
    bot = await t.connect("BgmBot");
    try {
      await waitFor(0, "harp", 5);
      unbroken("after coming back", 0, "bass", "harp");
      told = bot.waitForMessage(/^Scene town$/);
      bot.chat("/scene");
      await told;
    } finally {
      bot.disconnect();
    }
  } finally {
    bot.disconnect();
  }
});
