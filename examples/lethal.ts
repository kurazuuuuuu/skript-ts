import type { Script } from "../src/index.js";
import {
  broadcast,
  cancelEvent,
  damageAmount,
  damageIsLethal,
  equals,
  finalDamage,
  fmt,
  heal,
  ifElse,
  onDamage,
  script,
  setDamage,
  str,
  victim,
  when,
} from "../src/index.js";

// Nobody of this game dies: the hit that would kill is stopped and
// answered with full health. What armor and absorption hold off does
// not count. Engine-only. (A handler that reads damageIsLethal()
// alongside other damage-changing handlers wants priority:
// "highest".)
export const lethalScript: Script = script(
  onDamage(
    [
      when(
        equals(fmt(victim()), str("LethalBot")),
        broadcast(fmt("hit for ", damageAmount(), ", ", finalDamage(), " after armor")),
        // A hit of exactly one heart is made a big one.
        when(
          equals(damageAmount(), 1),
          setDamage(20),
          broadcast(fmt("now ", damageAmount(), ", ", finalDamage(), " after armor")),
        ),
        ifElse(
          damageIsLethal(),
          [cancelEvent(), heal(victim()), broadcast("saved")],
          [broadcast("survived")],
        ),
      ),
    ],
    { victim: "player" },
  ),
);
