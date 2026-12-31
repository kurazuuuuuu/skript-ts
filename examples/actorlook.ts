import type { Script } from "../src/index.js";
import { addEntityTag, defineActor, script, setAi, setAttribute } from "../src/index.js";

// Actors (engine-only) that turn to whoever is near: a figure that only
// ever turns, and a mob with a mind of its own, which turns its head. Left
// alone, a silverfish takes no interest in players.
export const actorlookScript: Script = script(
  defineActor(
    "figure",
    { type: "zombie", at: [6200.5, -60, 6200.5, 180], lookAtPlayers: true },
    (self) => [setAi(self, false), addEntityTag(self, "look-figure")],
  ),
  defineActor(
    "bug",
    { type: "silverfish", at: [6202.5, -60, 6200.5, 180], lookAtPlayers: true },
    (self) => [setAttribute(self, "movement speed", 0), addEntityTag(self, "look-bug")],
  ),
);
