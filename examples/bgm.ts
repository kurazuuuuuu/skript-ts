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

const WEST = 1000;
const at = (x: number, y: number, z: number) => location(x, y, z, world("world"));
/** Places side by side, 20 blocks wide each. */
const PLACES = ["town", "market", "forest", "cave", "shrine"] as const;
const areas = PLACES.map((scene, i) =>
  defineArea(`bgm_${scene}`, at(WEST + i * 20, -64, 1000), at(WEST + i * 20 + 19, 100, 1019)),
);

export const bgmScript: Script = script(
  ...bgm.definitions,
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
  // Play a scene by a name given at run time (here: also a wrong one).
  command("bgmgo", [cmdArg("text")], [bgm.play(player(), argument(1))]),
  command("scene", null, [
    when(bgm.isPlaying(player(), "cave"), send(player(), str("It is dark here"))),
    send(player(), fmt("Scene ", bgm.scene(player()))),
  ]),
);
