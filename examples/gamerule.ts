import type { Script } from "../src/index.js";
import {
  asNum,
  command,
  fmt,
  gameRuleOf,
  localVar,
  player,
  script,
  send,
  set,
  setGameRule,
  world,
} from "../src/index.js";
import type { Expr, Stmt } from "../src/index.js";

// Reading and writing game rules (engine-only): Skript 2.17.1 on Paper
// 1.21.11 has no working form for them (probed), so this sample has no
// .sk form. The names are the ones the /gamerule command takes.
//
//   /grshow  (player) say some rules of the main world
//   /grset   (player) change two rules, then say them again
//   /grwrite (player) write and read back, also in a named world

const tell = (name: string, value: Expr): Stmt[] => [
  set(localVar("value"), value),
  send(player(), fmt(`gamerule ${name}: `, localVar("value"))),
];

export const gameRuleScript: Script = script(
  command("grshow", null, [
    ...tell("advance_time", gameRuleOf("advance_time")),
    ...tell("doDaylightCycle", gameRuleOf("doDaylightCycle")),
    ...tell("maxEntityCramming", gameRuleOf("maxEntityCramming")),
    ...tell("unknown", gameRuleOf("noSuchRuleXYZ")),
    ...tell("no world", gameRuleOf("advance_time", world("nowhere"))),
    ...tell("main world", gameRuleOf("advance_time", world("world"))),
  ]),
  command("grset", null, [
    setGameRule("advance_time", false),
    setGameRule("doDaylightCycle", false),
    setGameRule("maxEntityCramming", 7),
    ...tell("advance_time", gameRuleOf("advance_time")),
    ...tell("doDaylightCycle", gameRuleOf("doDaylightCycle")),
    ...tell("maxEntityCramming", gameRuleOf("maxEntityCramming")),
  ]),
  command("grlegacy", null, [
    // The legacy name writes the same rule as its new name: flip it on
    // and off by the legacy name alone, reading both names back.
    setGameRule("doDaylightCycle", true),
    ...tell("doDaylightCycle", gameRuleOf("doDaylightCycle")),
    ...tell("advance_time", gameRuleOf("advance_time")),
    setGameRule("doDaylightCycle", false),
    ...tell("doDaylightCycle", gameRuleOf("doDaylightCycle")),
    ...tell("advance_time", gameRuleOf("advance_time")),
    // A number outside the rule's own range is rejected: the rule
    // stays as it was, and the trigger goes on.
    setGameRule("maxEntityCramming", -1),
    ...tell("maxEntityCramming", gameRuleOf("maxEntityCramming")),
  ]),
  command("grlegacy2", null, [
    // Legacy names whose meaning or type changed under them in 1.21.11:
    // disableRaids is the other way round from its canonical rule (raids),
    // and doFireTick is a boolean view over the integer rule
    // fire_spread_radius_around_player. Reading and writing by the legacy
    // name follows the legacy name's own meaning, as Paper's wrappers do.
    setGameRule("disableRaids", true),
    ...tell("disableRaids", gameRuleOf("disableRaids")),
    ...tell("raids", gameRuleOf("raids")),
    setGameRule("disableRaids", false),
    ...tell("disableRaids", gameRuleOf("disableRaids")),
    ...tell("raids", gameRuleOf("raids")),
    set(localVar("radius0"), gameRuleOf("fire_spread_radius_around_player")),
    // Set the radius away from the default 128 first, so writing true
    // has to change it to prove it does anything.
    setGameRule("fire_spread_radius_around_player", 3),
    ...tell("doFireTick", gameRuleOf("doFireTick")),
    ...tell("fire_spread_radius_around_player", gameRuleOf("fire_spread_radius_around_player")),
    setGameRule("doFireTick", true),
    ...tell("doFireTick", gameRuleOf("doFireTick")),
    ...tell("fire_spread_radius_around_player", gameRuleOf("fire_spread_radius_around_player")),
    setGameRule("doFireTick", 3),
    ...tell("doFireTick", gameRuleOf("doFireTick")),
    ...tell("fire_spread_radius_around_player", gameRuleOf("fire_spread_radius_around_player")),
    // Writing false sets it to 0, and it reads false there.
    setGameRule("doFireTick", false),
    ...tell("doFireTick", gameRuleOf("doFireTick")),
    ...tell("fire_spread_radius_around_player", gameRuleOf("fire_spread_radius_around_player")),
    setGameRule("fire_spread_radius_around_player", asNum(localVar("radius0"))),
  ]),
  command("grwrite", null, [
    setGameRule("maxEntityCramming", 24, world("world")),
    ...tell("maxEntityCramming", gameRuleOf("maxEntityCramming", world("world"))),
    // A value of the wrong kind leaves the rule unchanged.
    setGameRule("advance_time", 3),
    ...tell("advance_time", gameRuleOf("advance_time")),
    setGameRule("noSuchRuleXYZ", true),
    ...tell("unknown", gameRuleOf("noSuchRuleXYZ")),
  ]),
);
