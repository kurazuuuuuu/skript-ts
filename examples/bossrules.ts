import type { Script, Stmt } from "../src/index.js";
import {
  add,
  addEntityTag,
  argument,
  broadcast,
  cancelEvent,
  cmdArg,
  command,
  deleteVar,
  equals,
  every,
  executeConsoleCommand,
  fmt,
  isSet,
  memoryVar,
  minus,
  nameOf,
  onDamage,
  player,
  script,
  send,
  set,
  victim,
  wait,
  when,
} from "../src/index.js";
import { defineBoss } from "../src/addons/boss/index.js";

// The finer rules of bosses (engine-only), for the behavior suite: when
// the first skill of a phase comes, what a hit cancelled by another
// script leaves behind, and who gets a reward with minShare 0. For a
// boss to learn from, see boss.ts.

/** Ticks, and how many there were when the second phase began. */
const clock = memoryVar("bossrules.clock");
const began = memoryVar("bossrules.began");
/** While it is set, every hit is cancelled, and only after the boss has seen it. */
const shield = memoryVar("bossrules.shield");

const dummy = defineBoss("rules_dummy", {
  type: "iron golem",
  name: "Dummy",
  health: 5000,
  arena: { center: [5320.5, -60, 5208.5], radius: 16 },
  phases: {
    first: {
      below: 1,
      enter: (boss) => [addEntityTag(boss.entity(), "bossrules")],
      skills: { leave: { everyTicks: 60, run: (boss) => [boss.goTo("second")] } },
    },
    second: {
      below: 0.5,
      enter: () => [set(began, clock)],
      skills: {
        strike: {
          everyTicks: 20,
          run: () => [broadcast(fmt("bossrules: strike after ", minus(clock, began)))],
        },
      },
    },
  },
  minShare: 0,
  defeated: (p, share) => [broadcast(fmt("bossrules: ", nameOf(p), " took ", share))],
});

/** A console command runs when the script pauses, so each hit gets a pause of its own. */
const hit = (amount: number): Stmt[] => [
  executeConsoleCommand(
    fmt(`damage @e[tag=bossrules,limit=1] ${amount} minecraft:player_attack by `, player()),
  ),
  wait(2, "ticks"),
];

export const bossrulesScript: Script = script(
  every(1, "ticks", [add(clock, 1)]),
  ...dummy.definitions,
  // Below the boss's definitions, and so after its handler of the same priority.
  onDamage([when(dummy.is(victim()), when(isSet(shield), cancelEvent()))], {
    victim: "iron golem",
    priority: "highest",
  }),
  command(
    "bossrules",
    [cmdArg("text")],
    [
      when(equals(argument(1), "start"), dummy.summon()),
      when(equals(argument(1), "second"), dummy.goTo("second")),
      when(equals(argument(1), "half"), ...hit(2500)),
      when(
        equals(argument(1), "shield"),
        set(shield, true),
        ...hit(800),
        deleteVar(shield),
        ...hit(500), // softer, but the first one that counts
        ...hit(400), // too soon, and no harder
      ),
      send(player(), fmt("bossrules: ", argument(1), ", health ", dummy.healthRatio())),
    ],
    { permission: "skriptts.test.boss" },
  ),
);
