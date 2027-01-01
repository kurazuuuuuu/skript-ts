import type { Emitters } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    chatMessage: () => "message",
  },
  cond: {
    sprintStarts: "engine-only",
  },
  stmt: {
    setJoinMessage: "engine-only",
    setQuitMessage: "engine-only",
  },
  event: {
    join: () => "on join",
    firstJoin: () => "on first join",
    quit: () => "on quit",
    chat: () => "on chat",
    respawn: () => "on respawn",
    bedEnter: () => "on bed enter",
    bedLeave: () => "on bed leave",
    consume: () => "on consume",
    craft: () => "on craft",
    toggleSneak: () => "on toggle sneak",
    toggleSprint: "engine-only",
    // Feedback batch D: Skript has no swap-hand event under any
    // spelling, so the event exists only in the engine.
    swapHand: "engine-only",
  },
};
