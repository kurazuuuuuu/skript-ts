import { defineBehavior, type BehaviorBot, type SoundPacket } from "../../src/behavior.js";

/**
 * Sound effects, instruments and songs (examples/music.ts), asserted
 * on the sound packets two bots receive: names, volumes, pitches,
 * categories, order and the times between notes. The same
 * expectations run under Skript (the emitted .sk) and under the
 * engine jar (the IR). Nothing here is read back through a script.
 */

const HARP = "block.note_block.harp";
const BASS = "block.note_block.bass";
const HAT = "block.note_block.hat";
const GUITAR = "block.note_block.guitar";
const PLING = "block.note_block.pling";

/** Semitones from an instrument's base note to a pitch. */
const semitones = (n: number): number => 2 ** (n / 12);
const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.0001;

/** One expected note: tick, sound, semitones from F#, volume. */
type Expected = readonly [number, string, number, number];

// "Ode to Joy" at 8 ticks per quarter note, written out by hand
// (not computed by the library) with the base notes harp F#4 and
// bass F#2. Notes of one tick come in track order.
const ODE: readonly Expected[] = [
  [0, HARP, -2, 1],
  [0, BASS, -6, 0.8],
  [8, HARP, -2, 1],
  [16, HARP, -1, 1],
  [16, HAT, 0, 0.4],
  [24, HARP, 1, 1],
  [24, HAT, 0, 0.4],
  [32, HARP, 1, 1],
  [32, BASS, 1, 0.8],
  [40, HARP, -1, 1],
  [48, HARP, -2, 1],
  [48, HAT, 0, 0.4],
  [56, HARP, -4, 1],
  [56, HAT, 0, 0.4],
  [64, HARP, -6, 1],
  [64, BASS, -6, 0.8],
  [72, HARP, -6, 1],
  [80, HARP, -4, 1],
  [80, HAT, 0, 0.4],
  [88, HARP, -2, 1],
  [88, HAT, 0, 0.4],
  [96, HARP, -2, 1],
  [96, BASS, -11, 0.8],
  [96, BASS, 1, 0.8],
  [108, HARP, -4, 0.8],
  [112, HARP, -4, 1],
  [112, HAT, 0, 0.4],
  [120, HAT, 0, 0.4],
];

// Four passes of the waltz: a pass is 25.71 ticks, so passes start
// at ticks 0, 26, 51 and 77 (the rounded 25.71, 51.43 and 77.14).
const WALTZ: readonly Expected[] = [0, 26, 51, 77].flatMap((start): Expected[] => [
  [start, GUITAR, -6, 1],
  [start + 9, PLING, -2, 1],
  [start + 9, PLING, 1, 1],
  [start + 17, PLING, -2, 1],
  [start + 17, PLING, 1, 1],
]);

const show = (p: SoundPacket): string =>
  `${String(p.name)} volume ${String(p.volume)} pitch ${String(p.pitch)} ${String(p.category)}`;

/** The names, volumes, pitches, category and order of a performance. */
function checkNotes(what: string, got: readonly SoundPacket[], want: readonly Expected[]): void {
  want.forEach(([tick, name, semitone, volume], i) => {
    const p = got[i];
    if (
      p === undefined ||
      p.name !== name ||
      p.category !== "record" ||
      !near(p.pitch, semitones(semitone)) ||
      !near(p.volume, volume)
    ) {
      throw new Error(
        `${what}: note ${String(i)} (tick ${String(tick)}) should be ${name} volume ${String(volume)} ` +
          `pitch ${String(semitones(semitone))}, got ${p === undefined ? "nothing" : show(p)}`,
      );
    }
  });
  if (got.length !== want.length) {
    throw new Error(
      `${what}: expected ${String(want.length)} notes, got ${String(got.length)} (then ${show(got[want.length] as SoundPacket)})`,
    );
  }
}

/** The largest distance (ms) of a note from its tick, measured from the first note: a drift would add up here. */
function worstOffset(got: readonly SoundPacket[], want: readonly Expected[]): number {
  const start = (got[0] as SoundPacket).receivedAt;
  return Math.max(
    ...want.map(([tick], i) =>
      Math.abs((got[i] as SoundPacket).receivedAt - start - (tick as number) * 50),
    ),
  );
}

export default defineBehavior(async (t) => {
  const bot = await t.connect("MusicBot");
  const other = await t.connect("MusicBot2");
  try {
    // Out of reach of the flat world's slimes for the minute this takes.
    await t.console("gamemode creative MusicBot");
    await t.console("gamemode creative MusicBot2");
    await t.console("tp MusicBot 700.5 -60 700.5");
    await t.console("tp MusicBot2 702.5 -60 700.5");
    await t.passTicks(20);

    /** The bot's packets from an index on: only these scripts' sounds, not the world's own. */
    const heard = (b: BehaviorBot, from: number): SoundPacket[] =>
      b
        .soundPackets()
        .slice(from)
        .filter(
          (p) => p.name !== null && /note_block|^entity\.cat|example:|orb|anvil/.test(p.name),
        );
    const mark = (b: BehaviorBot): number => b.soundPackets().length;
    const expect = (ok: boolean, message: string): void => {
      if (!ok) throw new Error(message);
    };
    const waitCount = async (
      b: BehaviorBot,
      from: number,
      count: number,
      pick: (p: SoundPacket) => boolean = () => true,
    ): Promise<SoundPacket[]> => {
      const deadline = Date.now() + 20_000;
      for (;;) {
        const got = heard(b, from).filter(pick);
        if (got.length >= count) return got;
        if (Date.now() > deadline) {
          throw new Error(
            `${b.username} heard ${String(got.length)} of ${String(count)} sounds: ${got.map(show).join(" | ")}`,
          );
        }
        await t.sleep(50);
      }
    };

    // -- Sound effects --
    let m = mark(bot);
    let o = mark(other);
    bot.chat("/jingle");
    const [orb, anvil, pack] = (await waitCount(bot, m, 3)) as [
      SoundPacket,
      SoundPacket,
      SoundPacket,
    ];
    expect(
      orb.name === "entity.experience_orb.pickup" &&
        near(orb.volume, 0.5) &&
        near(orb.pitch, 1.5) &&
        orb.category === "master" &&
        orb.entityId !== null,
      `private effect: ${show(orb)} entity ${String(orb.entityId)}`,
    );
    expect(
      anvil.name === "block.anvil.land" &&
        near(anvil.volume, 1) &&
        near(anvil.pitch, 0.5) &&
        anvil.category === "block" &&
        anvil.entityId === null &&
        Math.abs(anvil.x - 700.5) < 1 &&
        Math.abs(anvil.z - 700.5) < 1,
      `public effect: ${JSON.stringify(anvil)}`,
    );
    expect(
      pack.soundName === "example:pack.chime" && near(pack.pitch, 1.25),
      `resource pack sound: ${JSON.stringify(pack)}`,
    );
    const otherHeard = (await waitCount(other, o, 2)).map((p) => p.name);
    expect(
      otherHeard.join() === "block.anvil.land,example:pack.chime",
      `the other player should hear the public sounds only: ${otherHeard.join()}`,
    );

    // -- Stopping sounds --
    bot.chat("/hush");
    const stopDeadline = Date.now() + 10_000;
    while (bot.soundStops().length < 3 && Date.now() < stopDeadline) await t.sleep(50);
    expect(
      JSON.stringify(bot.soundStops()) ===
        JSON.stringify([
          { category: "record", name: HARP },
          { category: "music", name: null },
          { category: null, name: null },
        ]),
      `stop packets: ${JSON.stringify(bot.soundStops())}`,
    );
    expect(other.soundStops().length === 0, "the other player's sounds should not be stopped");

    // -- No value: no listener or place, no sound; volume and pitch 1. --
    m = mark(bot);
    bot.chat("/nobody");
    await waitCount(bot, m, 1);
    await t.passTicks(6);
    const plain = heard(bot, m);
    expect(
      plain.map(show).join() === "block.note_block.bit volume 1 pitch 1 master",
      `sounds without values: ${plain.map(show).join(" | ")}`,
    );

    // -- Instruments --
    m = mark(bot);
    bot.chat("/meow");
    const meow = await waitCount(bot, m, 5);
    const meowWant: [string, number, number, string][] = [
      ["entity.cat.ambient", 0, 1, "master"],
      ["entity.cat.ambient", 7, 0.5, "master"],
      [HARP, -6, 1, "record"],
      [HARP, -2, 1, "record"],
      [HARP, 1, 1, "record"],
    ];
    meowWant.forEach(([name, semitone, volume, category], i) => {
      const p = meow[i] as SoundPacket;
      expect(
        p.name === name &&
          near(p.pitch, semitones(semitone)) &&
          near(p.volume, volume) &&
          p.category === category,
        `instrument note ${String(i)}: ${show(p)}`,
      );
    });

    // -- A song alone: every note on its tick. Arrival times also
    // carry the machine's own hiccups, so a slow run is measured
    // again; a real drift would show every time. --
    const perform = async (command: string, want: readonly Expected[]): Promise<void> => {
      let worst = 0;
      for (let attempt = 0; attempt < 3; attempt++) {
        const from = mark(bot);
        const otherFrom = mark(other);
        bot.chat(command);
        await waitCount(bot, from, want.length);
        // Nothing may follow the last note.
        await t.passTicks(20);
        const got = heard(bot, from);
        checkNotes(command, got, want);
        expect(heard(other, otherFrom).length === 0, `${command} should be private`);
        worst = worstOffset(got, want);
        if (worst <= 45) return;
      }
      throw new Error(`${command}: a note came ${String(worst)} ms off its tick in every attempt`);
    };
    await perform("/ode", ODE);
    // Passes of 26, 25 and 26 ticks.
    await perform("/waltz", WALTZ);

    // -- Playbacks at the same time: the same song privately and at
    // a place, half-way into each other, and another song on top. --
    m = mark(bot);
    o = mark(other);
    bot.chat("/ode");
    await waitCount(bot, m, 8);
    other.chat("/stage");
    await waitCount(other, o, 3);
    bot.chat("/waltz");
    const isWaltz = (p: SoundPacket): boolean => p.name === GUITAR || p.name === PLING;
    const atPlace = (p: SoundPacket): boolean => p.entityId === null;
    await waitCount(other, o, ODE.length);
    await t.passTicks(10);
    const mixed = heard(bot, m);
    checkNotes(
      "private song",
      mixed.filter((p) => !isWaltz(p) && !atPlace(p)),
      ODE,
    );
    checkNotes("song at a place", mixed.filter(atPlace), ODE);
    checkNotes("second song", mixed.filter(isWaltz), WALTZ);
    checkNotes("song at a place, other player", heard(other, o), ODE);

    // -- Starting the same playback again replaces it. --
    m = mark(bot);
    bot.chat("/ode");
    await waitCount(bot, m, 4);
    const again = mark(bot);
    bot.chat("/ode");
    await waitCount(bot, again, ODE.length);
    await t.passTicks(30);
    const restarted = heard(bot, m);
    checkNotes("restarted song", restarted.slice(restarted.length - ODE.length), ODE);
    expect(
      restarted.length < ODE.length + 10,
      `the replaced playback went on: ${String(restarted.length)} notes`,
    );

    // -- Looping and stopping: only the named playback stops. --
    m = mark(bot);
    o = mark(other);
    bot.chat("/odeloop");
    await waitCount(bot, m, 2);
    other.chat("/stage");
    await waitCount(other, o, 2);
    const looped = await waitCount(bot, m, ODE.length + 5, (p) => !atPlace(p));
    checkNotes("first pass", looped.slice(0, ODE.length), ODE);
    checkNotes("second pass", looped.slice(ODE.length, ODE.length + 5), ODE.slice(0, 5));
    const seam =
      (looped[ODE.length] as SoundPacket).receivedAt - (looped[0] as SoundPacket).receivedAt;
    expect(
      Math.abs(seam - 6400) < 250,
      `the second pass started after ${String(seam)} ms, not 6400`,
    );
    o = mark(other);
    other.chat("/stage");
    await waitCount(other, o, 2);
    bot.chat("/odestop");
    await t.passTicks(10);
    const stopped = heard(bot, m).filter((p) => !atPlace(p)).length;
    await waitCount(other, o, ODE.length);
    expect(
      heard(bot, m).filter((p) => !atPlace(p)).length === stopped,
      "the looping playback went on after stop",
    );
    checkNotes("the other playback after a stop", heard(other, o), ODE);

    o = mark(other);
    other.chat("/stage");
    await waitCount(other, o, 2);
    bot.chat("/stagestop");
    await t.passTicks(10);
    const quiet = heard(other, o).length;
    await t.passTicks(30);
    expect(heard(other, o).length === quiet, "the song at a place went on after stop");

    // -- A reload leaves a playback running, and it can still be stopped. --
    m = mark(bot);
    bot.chat("/odeloop");
    await waitCount(bot, m, 2);
    await t.console(t.mode === "skript" ? "skript reload music" : "skript-ts reload");
    await waitCount(bot, m, ODE.length + 3);
    bot.chat("/odestop");
    await t.passTicks(10);
    const reloaded = heard(bot, m).length;
    await t.passTicks(30);
    expect(heard(bot, m).length === reloaded, "a playback from before a reload went on after stop");

    // -- A player who leaves ends their looping playback. --
    other.chat("/odeloop");
    await t.passTicks(20);
    other.disconnect();
    await t.passTicks(30);
    const back = await t.connect("MusicBot2");
    try {
      await t.passTicks(50);
      expect(heard(back, 0).length === 0, "the playback survived the player's leaving");
      // -- stopAll ends every playback. --
      m = mark(bot);
      bot.chat("/ode");
      back.chat("/stage");
      await waitCount(bot, m, 6);
      bot.chat("/musicstop");
      await t.passTicks(10);
      const silent = heard(bot, m).length;
      await t.passTicks(30);
      expect(heard(bot, m).length === silent, "a playback went on after stopAll");
    } finally {
      back.disconnect();
    }
  } finally {
    bot.disconnect();
    other.disconnect();
  }
});
