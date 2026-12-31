import {
  argument,
  asPlayer,
  attacker,
  command,
  defineQuest,
  equals,
  fmt,
  give,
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

// A quest: accept it, kill three zombies, report back. What the
// commands do here is what the dialog of an NPC would run.
//
//   /quest accept   start it
//   /quest report   finish it and get the reward
//   /quest status   what to do now
//   /quest reset    forget it
//   /quest old      as if saved by an earlier version, in which the
//                   stage "hunt" was called "slay"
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

export const questScript: Script = script(
  ...trial.definitions,
  // Only a player's kill counts: for any other attacker nothing happens.
  onDeath([trial.progress(asPlayer(attacker()), "hunt")], { victim: "zombie" }),
  command("quest", "text", [
    when(equals(argument(1), "accept"), trial.start(player())),
    when(equals(argument(1), "report"), trial.advance(player(), "report")),
    when(equals(argument(1), "reset"), trial.reset(player())),
    when(
      equals(argument(1), "old"),
      set(variable("quest_smith_trial", uuidOf(player())), "slay"),
      set(variable("questcount_smith_trial", uuidOf(player())), 2),
    ),
    when(
      equals(argument(1), "status"),
      when(trial.notStarted(player()), send(player(), "試練: まだ受けていない")),
      when(trial.is(player(), "hunt"), send(player(), "試練: 狩りの途中")),
      when(trial.is(player(), "done"), send(player(), "試練: 終えた")),
      send(player(), fmt("試練の目標: ", trial.goal(player()))),
    ),
  ]),
);
