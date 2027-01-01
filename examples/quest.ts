import {
  argument,
  asItem,
  asPlayer,
  attacker,
  command,
  equals,
  fmt,
  give,
  giveItem,
  onDeath,
  player,
  script,
  send,
  set,
  uuidOf,
  variable,
  when,
} from "../src/index.js";
import type { Script } from "../src/index.js";
import { defineQuest } from "../src/addons/quest/index.js";

// A quest: accept it, kill three zombies, report back. What the
// commands do here is what the dialog of an NPC would run.
//
//   /quest accept   start it
//   /quest report   finish it and get the reward
//   /quest status   what to do now
//   /quest reset    forget it
//   /quest old      as if saved by an earlier version, in which the
//                   stage "hunt" was called "slay"
//   /quest hoard    a second quest from start to end at once, with
//                   a reward that may not fit
export const trial = defineQuest("smith_trial", {
  title: "鍛冶屋の試練",
  first: "hunt",
  stages: {
    hunt: { goal: "ゾンビを倒す", count: 3, next: "report" },
    report: { goal: "鍛冶屋に報告する", next: "done" },
  },
  renamed: { slay: "hunt" },
  onStage: (p, goal) => [send(p, fmt("&6次の目標: &f", goal))],
  reward: (p) => [give(p, "diamond", 3), give(p, "gold ingot", 5), send(p, "&a試練を終えた!")],
  noRoom: (p) => [send(p, "&c持ち物に空きが無い")],
});

export const hoard = defineQuest("smith_hoard", {
  title: "鍛冶屋の蓄え",
  first: "ask",
  stages: { ask: { goal: "蓄えをもらう", next: "done" } },
  reward: (p) => [
    give(p, "iron ingot", 1),
    // Dropped in stacks when the iron took the last room it needs.
    give(p, "gold ingot", 200),
    // Nothing sets this one: it is skipped.
    giveItem(p, asItem(variable("quest_nothing"))),
    send(p, "&a蓄えをもらった!"),
  ],
  noRoom: (p) => [send(p, "&c持ち物に空きが無い")],
});

export const questScript: Script = script(
  ...trial.definitions,
  ...hoard.definitions,
  // Only a player's kill counts: for any other attacker nothing happens.
  onDeath([trial.progress(asPlayer(attacker()), "hunt")], { victim: "zombie" }),
  command("quest", "text", [
    when(equals(argument(1), "accept"), trial.start(player())),
    when(equals(argument(1), "report"), trial.advance(player(), "report")),
    when(equals(argument(1), "reset"), trial.reset(player())),
    when(equals(argument(1), "hoard"), hoard.start(player()), hoard.advance(player(), "ask")),
    when(
      equals(argument(1), "old"),
      set(variable("quest_smith_trial", uuidOf(player())), "slay"),
      set(variable("questcount_smith_trial", uuidOf(player())), 2),
    ),
    when(
      equals(argument(1), "status"),
      ...trial
        .byStage(player(), {
          notStarted: "試練: まだ受けていない",
          hunt: "試練: 狩りの途中",
          report: "試練: 狩りを終えた",
          done: "試練: 終えた",
        })
        .map(([isHere, text]) => when(isHere, send(player(), text))),
      send(player(), fmt("試練の目標: ", trial.goal(player()))),
    ),
  ]),
);
