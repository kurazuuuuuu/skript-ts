import type { Script } from "../src/index.js";
import {
  addEntityTag,
  argument,
  cmdArg,
  command,
  equals,
  executeConsoleCommand,
  fmt,
  give,
  ifElse,
  locationOf,
  not,
  player,
  script,
  send,
  setAttribute,
  setTargetOf,
  setVelocity,
  spawnParticle,
  stopIf,
  wait,
  when,
} from "../src/index.js";
import { defineBoss } from "../src/addons/boss/index.js";

// A boss with two phases and two skills (engine-only). It has 5000
// health, far more than an entity can have, and everybody who took at
// least 2% of it gets a reward.
//
//   /boss start   begin the fight
//   /boss stop    end it without a winner
//   /boss slam    use a skill now
//   /boss state   what is going on
export const golem = defineBoss("stone_golem", {
  type: "iron golem",
  name: "&7Stone Golem",
  health: 5000,
  arena: { center: [5208.5, -60, 5208.5], radius: 16 },
  phases: {
    calm: {
      below: 1,
      enter: (boss) => [
        addEntityTag(boss.entity(), "boss-golem"),
        boss.forArena((p) => [send(p, "The Stone Golem wakes up.")]),
      ],
      skills: {
        slam: {
          everyTicks: 100,
          run: (boss) => [
            boss.forArena((p) => [send(p, "The golem raises its arms...")]),
            wait(1, "seconds"),
            // It may have fallen in the meantime.
            stopIf(not(boss.alive())),
            spawnParticle("EXPLOSION", locationOf(boss.entity())),
            boss.forArena((p) => [setVelocity(p, 0, 0.6, 0), send(p, "The ground shakes!")]),
          ],
        },
      },
    },
    rage: {
      below: 0.5,
      barColor: "purple",
      enter: (boss) => [
        setAttribute(boss.entity(), "movement speed", 0.4),
        boss.forArena((p) => [send(p, "The golem is furious!")]),
      ],
      skills: {
        hunt: {
          everyTicks: 60,
          run: (boss) => [
            boss.forArena((p) => [
              setTargetOf(boss.entity(), p),
              send(p, "The golem is coming for you!"),
            ]),
          ],
        },
      },
    },
  },
  defeated: (p, share) => [
    send(p, fmt("The Stone Golem has fallen! Your share: ", share)),
    give(p, "gold ingot", 5),
  ],
});

/** For the behavior suite: a hit of a fixed amount by the player. */
const hit = (amount: number) =>
  executeConsoleCommand(
    fmt(`damage @e[tag=boss-golem,limit=1] ${amount} minecraft:player_attack by `, player()),
  );

export const bossScript: Script = script(
  ...golem.definitions,
  command(
    "boss",
    [cmdArg("text")],
    [
      when(equals(argument(1), "start"), golem.summon()),
      when(equals(argument(1), "stop"), golem.dismiss()),
      when(equals(argument(1), "slam"), golem.use("slam")),
      when(equals(argument(1), "rage"), golem.goTo("rage")),
      // All within a tick: only what a hit has more than the last one counts, 700.
      when(equals(argument(1), "flurry"), hit(500), hit(500), hit(300), hit(700)),
      ifElse(
        golem.alive(),
        [
          send(player(), fmt("boss: ", argument(1), ", health ", golem.healthRatio())),
          when(golem.inPhase("calm"), send(player(), "boss: calm")),
          when(golem.inPhase("rage"), send(player(), "boss: rage")),
        ],
        [send(player(), fmt("boss: ", argument(1), ", no fight"))],
      ),
    ],
    { permission: "skriptts.example.boss" }, // operators have it
  ),
);
