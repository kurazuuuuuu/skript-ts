import {
  and,
  asPlayer,
  attacker,
  fmt,
  give,
  onDeath,
  player,
  script,
  send,
  setAttribute,
  setVelocity,
} from "../src/index.js";
import type { Script } from "../src/index.js";
import { defineBoss } from "../src/addons/boss/index.js";
import { defineNpc } from "../src/addons/npc/index.js";
import { defineQuest } from "../src/addons/quest/index.js";

// A small story made of a quest, a boss and an NPC (engine-only):
//
//   1. The farmer asks for help, and the player accepts.
//   2. They defeat three zombies and tell the farmer.
//   3. The farmer calls the beast. Whoever fights it gets gold.
//   4. The farmer thanks those who were on the quest.
//
// To make a story of your own, start with the stages of the quest. Where
// it takes place is in two lines: `center` of the boss and `at` of the NPC.

// --- The quest: what there is to do, in order --------------------------------

const quest = defineQuest("farm", {
  title: "Trouble on the farm",
  first: "zombies",
  stages: {
    zombies: { goal: "Defeat zombies", count: 3, next: "report" },
    report: { goal: "Tell the farmer", next: "beast" },
    beast: { goal: "Defeat the beast", next: "thanks" },
    thanks: { goal: "Go back to the farmer", next: "done" },
  },
  onStage: (p, goal) => [send(p, fmt("&6Quest: &f", goal))],
  reward: (p) => [give(p, "emerald", 10), send(p, "&6Quest: &aFinished!")],
  noRoom: (p) => [send(p, "&6Quest: &cMake room for the reward first.")],
});

// --- The boss: it knows the quest --------------------------------------------

const beast = defineBoss("farm_beast", {
  type: "ravager",
  name: "&cThe Beast",
  health: 300,
  arena: { center: [-700.5, -60, 724.5], radius: 16 },
  phases: {
    calm: {
      below: 1,
      skills: {
        stomp: {
          everyTicks: 100,
          run: (boss) => [boss.forArena((p) => [setVelocity(p, 0, 0.8, 0)])],
        },
      },
    },
    angry: {
      below: 0.5,
      barColor: "purple",
      enter: (boss) => [
        setAttribute(boss.entity(), "movement speed", 0.4),
        boss.forArena((p) => [send(p, "&cThe Beast is angry!")]),
      ],
    },
  },
  // For everybody who fought. Only who is in the stage "beast" moves on in the quest.
  defeated: (p) => [
    send(p, "&cThe Beast &fis defeated!"),
    give(p, "gold ingot", 5),
    quest.advance(p, "beast"),
  ],
});

// --- The NPC: it knows both --------------------------------------------------

const farmer = defineNpc("farmer", {
  at: [-700.5, -60, 700.5, 180],
  name: "&eFarmer",
  lookAtPlayers: true,
  open: (p) => [
    // Comes first, because it is a special case of the stage "beast".
    [and(quest.is(p, "beast"), beast.alive()), "fight"],
    ...quest.byStage(p, {
      notStarted: "hello",
      zombies: "waiting",
      report: "report",
      beast: "ready",
      thanks: "thanks",
      done: "friend",
    }),
  ],
  dialog: {
    hello: {
      say: ["Zombies trample my field every night.", "Can you help me?"],
      choices: {
        yes: { label: "&a[I will help]", to: "waiting", run: [quest.start(player())] },
        no: { label: "&c[Not now]", to: null },
      },
    },
    waiting: { say: [fmt("I am counting on you. ", quest.goal(player()))] },
    report: {
      say: ["It is quiet tonight. But something bigger leads them."],
      choices: {
        on: { label: "&a[Go on]", to: "ready", run: [quest.advance(player(), "report")] },
      },
    },
    ready: {
      say: ["The beast is in the field behind me. Bring your friends!"],
      choices: {
        yes: { label: "&a[Call it]", to: "fight", run: [beast.summon()] },
        no: { label: "&c[Not yet]", to: null },
      },
    },
    fight: { say: ["There it is! Get it!"] },
    thanks: {
      say: ["You saved my field! Take this."],
      choices: {
        take: {
          label: "&a[Thank you]",
          // Only once the reward is paid: it may have to wait for room.
          to: (p) => [[quest.is(p, "done"), "friend"]],
          run: [quest.advance(player(), "thanks")],
        },
      },
    },
    friend: { say: ["The wheat grows well, thanks to you."] },
  },
});

export const adventureScript: Script = script(
  ...quest.definitions,
  ...beast.definitions,
  ...farmer.definitions,
  onDeath([quest.progress(asPlayer(attacker()), "zombies")], { victim: "zombie" }),
);
