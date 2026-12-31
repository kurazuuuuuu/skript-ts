import type { Script } from "../src/index.js";
import {
  add,
  chord,
  command,
  defineSong,
  deleteVar,
  listAdd,
  listVar,
  locationOf,
  loopPlayers,
  loopPlayer,
  noteBlock,
  noteLoop,
  num,
  part,
  player,
  playSound,
  sampler,
  script,
  sequence,
  set,
  stopAllSounds,
  stopSound,
  variable,
  wait,
} from "../src/index.js";

// Sound effects, instruments and songs (docs/reference.md, "Sound
// and music").

// /jingle: sound effects with volume, pitch, category and listener.
const jingle = command("jingle", null, [
  // Only the player hears it, and it moves along with them.
  playSound("entity.experience_orb.pickup", player(), { volume: 0.5, pitch: 1.5, to: player() }),
  // Everybody around hears it, on the "Blocks" slider.
  playSound("block.anvil.land", locationOf(player()), { pitch: 0.5, category: "block" }),
  // Volume and pitch may be computed, and the listeners a list.
  set(variable("jingle_pitch"), num(1)),
  add(variable("jingle_pitch"), num(0.25)),
  deleteVar(listVar("jingle_players")),
  loopPlayers([listAdd(listVar("jingle_players"), loopPlayer())]),
  playSound("example:pack.chime", locationOf(player()), {
    pitch: variable("jingle_pitch"),
    to: listVar("jingle_players"),
  }),
]);

// /hush: cut one sound, one category, and then everything.
const hush = command("hush", null, [
  stopSound("block.note_block.harp", player(), { category: "record" }),
  stopAllSounds(player(), { category: "music" }),
  stopAllSounds(player()),
]);

// /meow: any sound is an instrument once its base note is given.
const cat = sampler("entity.cat.ambient", "A4");
const harp = noteBlock("harp");
const meow = command("meow", null, [
  cat.triggerAttack("A4", { to: player() }),
  wait(num(4), "ticks"),
  cat.triggerAttack("E5", { to: player(), volume: 0.5 }),
  wait(num(4), "ticks"),
  ...harp.triggerAttack(["C4", "E4", "G4"], { at: locationOf(player()) }),
]);

// The opening of Beethoven's "Ode to Joy" (public domain) for harp,
// bass and drums. At bpm 150 an eighth note is exactly 4 ticks.
export const ode = defineSong("ode", {
  bpm: 150,
  tracks: [
    {
      instrument: harp,
      part: [
        sequence(["E4", "E4", "F4", "G4", "G4", "F4", "E4", "D4"], "4n"),
        sequence(["C4", "C4", "D4", "E4"], "4n", { start: "2m" }),
        part(
          [
            { time: 0, note: "E4", duration: "4n." },
            { time: "4n.", note: "D4", velocity: 0.8 },
            { time: "0:2", note: "D4", duration: "2n" },
          ],
          { start: "3m" },
        ),
      ],
    },
    {
      instrument: noteBlock("bass"),
      volume: 0.8,
      part: sequence(["C2", "G2", "C2", chord("G1", "G2")], "1m"),
    },
    {
      // Percussion: "x" is the recorded sound, an array divides its step.
      instrument: noteBlock("hat"),
      volume: 0.4,
      part: sequence([null, ["x", "x"]], "2n", { loop: true }),
    },
  ],
});

// An original waltz figure. At bpm 140 a measure of three quarters
// is 25.71... ticks, so looping it shows that rounding never adds up.
export const waltz = defineSong("waltz", {
  bpm: 140,
  timeSignature: 3,
  tracks: [
    { instrument: noteBlock("guitar"), part: noteLoop("C3", "1m", { loop: 1 }) },
    {
      // Two samples give one instrument four octaves.
      instrument: sampler({ "F#2": "block.note_block.bass", "F#4": "block.note_block.pling" }),
      part: part([
        ["0:1", ["E4", "G4"]],
        ["0:2", ["E4", "G4"]],
      ]),
    },
  ],
});

// /nobody: without a listener or a place nothing plays; without a
// volume or pitch both are 1. (The variables here are never set.)
const nobody = command("nobody", null, [
  playSound("block.note_block.bell", player(), { to: variable("music_unset") }),
  playSound("block.note_block.bell", variable("music_unset")),
  playSound("block.note_block.bit", player(), {
    volume: variable("music_unset"),
    pitch: variable("music_unset"),
  }),
  // Private to nobody: silence, not a public performance.
  waltz.play({ to: variable("music_unset"), at: locationOf(player()) }),
]);

export const musicScript: Script = script(
  ...ode.defs,
  ...waltz.defs,
  jingle,
  hush,
  nobody,
  meow,
  // Private to the player, and following them.
  command("ode", null, [ode.play({ to: player() })]),
  command("odeloop", null, [ode.play({ to: player(), loop: true })]),
  command("odestop", null, [ode.stop({ to: player() })]),
  // Public, around a place, under a name.
  command("stage", null, [ode.play({ at: locationOf(player()), id: "stage" })]),
  command("stagestop", null, [ode.stop({ id: "stage" })]),
  command("waltz", null, [waltz.play({ to: player(), loop: 4 })]),
  command("musicstop", null, [ode.stopAll(), waltz.stopAll()]),
);
