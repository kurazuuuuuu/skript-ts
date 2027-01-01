import type { Script } from "../src/index.js";
import {
  argument,
  cmdArg,
  command,
  defineArea,
  defineBgm,
  every,
  fmt,
  isInArea,
  location,
  loopPlayer,
  loopPlayers,
  noteBlock,
  player,
  script,
  send,
  sequence,
  str,
  when,
  world,
} from "../src/index.js";

// Background music that follows the players from place to place
// (docs/reference/bgm.md). The pieces are made for this example. At bpm 150
// a measure is 32 ticks.
const bass = { instrument: noteBlock("bass"), volume: 0.5, part: sequence(["C2", "G1"], "1m") };

export const bgm = defineBgm("bgm", {
  bpm: 150,
  fade: 1,
  phrase: 2,
  scenes: {
    town: {
      key: "C",
      tracks: [
        bass,
        {
          instrument: noteBlock("harp"),
          volume: 0.8,
          part: sequence(["C4", "E4", "G4", "B3"], "2n"),
        },
      ],
    },
    // The same piece with another voice: the bass goes on without a break.
    market: {
      key: "C",
      variationOf: "town",
      tracks: [
        bass,
        {
          instrument: noteBlock("pling"),
          volume: 0.6,
          part: sequence(["G4", "C4", "D4", "B3"], "2n"),
        },
      ],
    },
    // A neighbouring key: both overlap for a moment.
    forest: {
      key: "Am",
      tracks: [
        {
          instrument: noteBlock("iron_xylophone"),
          volume: 0.4,
          part: sequence(["A3", "C4", "E4", "B4"], "2n"),
        },
      ],
    },
    // A key far away: the last scene fades before this one begins.
    cave: {
      key: "F#",
      tracks: [
        { instrument: noteBlock("didgeridoo"), volume: 0.7, part: sequence(["F#2", "C#2"], "1m") },
      ],
    },
    // No tracks: silence.
    shrine: {},
    fight: {
      key: "C",
      priority: 1,
      tracks: [{ instrument: noteBlock("bit"), volume: 0.5, part: sequence(["C4", "C4"], "2n") }],
    },
  },
});

// A second background music with no silent scene at all: a name that is no
// scene still has to end in silence, and stop has to end that silence.
export const bgm2 = defineBgm("bgm2", {
  bpm: 150,
  fade: 1,
  phrase: 2,
  scenes: {
    town: {
      key: "C",
      tracks: [
        bass,
        {
          instrument: noteBlock("harp"),
          volume: 0.8,
          part: sequence(["C4", "E4", "G4", "B3"], "2n"),
        },
      ],
    },
    cave: {
      key: "F#",
      tracks: [
        { instrument: noteBlock("didgeridoo"), volume: 0.7, part: sequence(["F#2", "C#2"], "1m") },
      ],
    },
  },
});

// A third background music for one change the others do not show: a
// variation begun while the far-apart scene before it is still counted
// as fading, so the variation has to wait for it. fade is 3 here, so
// the wait is longer than the old scene's fade-out would be. The tempo
// is double the others', so the suite stays within its time budget.
export const bgm3 = defineBgm("bgm3", {
  bpm: 300,
  fade: 3,
  scenes: {
    x: {
      key: "F#",
      tracks: [
        { instrument: noteBlock("didgeridoo"), volume: 0.7, part: sequence(["F#2", "C#2"], "1m") },
      ],
    },
    a: {
      key: "C",
      tracks: [
        bass,
        {
          instrument: noteBlock("harp"),
          volume: 0.8,
          part: sequence(["C4", "E4", "G4", "B3"], "2n"),
        },
      ],
    },
    a2: {
      key: "C",
      variationOf: "a",
      tracks: [
        bass,
        {
          instrument: noteBlock("pling"),
          volume: 0.6,
          part: sequence(["G4", "C4", "D4", "B3"], "2n"),
        },
      ],
    },
  },
});

const WEST = 1000;
const at = (x: number, y: number, z: number) => location(x, y, z, world("world"));
/** Places side by side, 20 blocks wide each. */
const PLACES = ["town", "market", "forest", "cave", "shrine"] as const;
const areas = PLACES.map((scene, i) =>
  defineArea(`bgm_${scene}`, at(WEST + i * 20, -64, 1000), at(WEST + i * 20 + 19, 100, 1019)),
);

export const bgmScript: Script = script(
  ...bgm.definitions,
  ...bgm2.definitions,
  ...bgm3.definitions,
  command("bgm2go", [cmdArg("text")], [bgm2.play(player(), argument(1))]),
  command("bgm2stop", null, [bgm2.stop(player())]),
  command("bgm3go", [cmdArg("text")], [bgm3.play(player(), argument(1))]),
  command("bgm3stop", null, [bgm3.stop(player())]),
  command("bgm2scene", null, [send(player(), fmt("Scene ", bgm2.scene(player())))]),
  ...areas,
  // Nothing happens while the place is the same.
  every(10, "ticks", [
    loopPlayers(
      PLACES.map((scene) =>
        when(isInArea(loopPlayer(), `bgm_${scene}`), bgm.play(loopPlayer(), scene)),
      ),
    ),
  ]),
  command("fight", null, [bgm.overlay(player(), "fight")]),
  command("fightover", null, [bgm.endOverlay(player(), "fight")]),
  command("bgmstop", null, [bgm.stop(player())]),
  command("bgmcut", null, [bgm.stop(player(), { now: true })]),
  command("scene", null, [
    when(bgm.isPlaying(player(), "cave"), send(player(), str("It is dark here"))),
    send(player(), fmt("Scene ", bgm.scene(player()))),
  ]),
);
