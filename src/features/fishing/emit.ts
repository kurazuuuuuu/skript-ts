import type { Emitters } from "../../emit-core.js";
import { emitValue, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    hookedEntity: () => "hooked entity",
    fishingHook: () => "fishing hook",
    eventFishingState: () => "event-fishing state",
    fishingState: (e) => {
      // A state literal is written BARE, like a weather
      // or game mode literal (phase 22).
      return e.name;
    },
    fishingWaitTime: (e) => `${e.bound} fishing wait time`,
    fishingBiteTime: () => "fishing bite time",
    fishingApproachAngle: (e) => `${e.bound} fishing approach angle`,
  },
  stmt: {
    setFishingWaitTime: (s, prefix, path) => [
      own(`${prefix}set ${s.bound} fishing wait time to ${emitValue(s.value)}`, path, s.loc),
    ],
    setFishingBiteTime: (s, prefix, path) => [
      own(`${prefix}set fishing bite time to ${emitValue(s.value)}`, path, s.loc),
    ],
    setFishingApproachAngle: (s, prefix, path) => [
      own(`${prefix}set ${s.bound} fishing approach angle to ${emitValue(s.value)}`, path, s.loc),
    ],
  },
  event: {
    fishCast: () => "on fishing line cast",
    fishApproach: () => "on fish approaching",
    fishBite: () => "on fish bite",
    fishCaught: () => "on fish caught",
    entityHooked: () => "on entity hooked",
    hookInGround: () => "on bobber in ground",
    fishEscape: () => "on fish escape",
    fishReelIn: () => "on fishing rod reel in",
    fishingStateChange: () => "on fishing state change",
  },
};
