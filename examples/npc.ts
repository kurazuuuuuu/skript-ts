import {
  equals,
  fmt,
  give,
  item,
  memoryVar,
  player,
  script,
  set,
  setEquipment,
} from "../src/index.js";
import type { Script } from "../src/index.js";
import { defineNpc } from "../src/addons/npc/index.js";

// An NPC with a conversation (engine-only): right-click the baker. The
// NPC knows nothing about what it is for. What it does are ordinary
// statements in `run`, and what it remembers ordinary conditions in `open`.
const served = memoryVar("npc_sample_served", player());

export const baker = defineNpc("baker", {
  at: [-300.5, -60, 300.5, 180],
  name: "&6Baker",
  lookAtPlayers: true,
  onSpawn: (self) => [setEquipment(self, "mainhand", item("bread"))],
  secondsPerLine: 1,
  open: () => [[equals(served, true), "again"], "hello"],
  dialog: {
    hello: {
      say: [
        fmt("Good morning, ", player(), "!"),
        "The bread is still warm.",
        "Would you like some?",
      ],
      choices: {
        yes: {
          label: "&a[Yes, please]",
          to: "here",
          run: [give(player(), "bread", 1), set(served, true)],
        },
        no: { label: "&c[No, thanks]", to: null },
      },
    },
    here: { say: ["Here you are.", "Enjoy!"] },
    again: { say: ["One loaf each, I am afraid."] },
  },
});

export const npcScript: Script = script(...baker.definitions);
