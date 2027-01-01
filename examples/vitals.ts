import type { AttributeOperation, Expr, Script, Stmt } from "../src/index.js";
import {
  argument,
  asNum,
  attributeOf,
  cancelEvent,
  cmdArg,
  command,
  dividedBy,
  equals,
  fmt,
  ifElse,
  isSet,
  isSprinting,
  levelOf,
  memoryVar,
  minus,
  onDamage,
  onToggleSprint,
  player,
  removeAttributeModifier,
  script,
  send,
  set,
  setAttributeModifier,
  setDamage,
  setFinalDamage,
  showExperience,
  showRealExperience,
  times,
  totalAttributeOf,
  when,
} from "../src/index.js";

// Health and stamina that the script keeps itself (engine-only; the build
// emits only vitals.ir.json). It does nothing to a player who has not used
// one of its commands.

/** Hearts of somebody who used /vhealth. The ten on the screen stand for all of them. */
const MAX_HEALTH = 40;
const healthLeft = (who: Expr) => memoryVar("vitals-health", who);
const finalHit = (who: Expr) => memoryVar("vitals-hit", who);
const tired = (who: Expr) => memoryVar("vitals-tired", who);

/** What changes the speed: how, and by how much. */
const MODIFIERS: Record<string, [AttributeOperation, number]> = {
  boots: ["add", 0.1],
  meal: ["add share", 0.5],
  potion: ["add share", 0.25],
  dash: ["multiply", 2],
  slime: ["multiply", 0.5],
};
const speed = send(
  player(),
  fmt(
    "speed: ",
    times(attributeOf(player(), "movement speed"), 1000),
    " -> ",
    times(totalAttributeOf(player(), "movement speed"), 1000),
  ),
);
const sprinting: Stmt = ifElse(
  isSprinting(player()),
  [send(player(), "sprinting: yes")],
  [send(player(), "sprinting: no")],
);

export const vitalsScript: Script = script(
  command("vhealth", null, [
    set(healthLeft(player()), MAX_HEALTH),
    send(player(), fmt("health: ", healthLeft(player()))),
  ]),
  // Last of all handlers, so that it sees what the others made of the damage.
  onDamage(
    (ctx) => [
      when(
        isSet(healthLeft(ctx.victim())),
        set(healthLeft(ctx.victim()), minus(healthLeft(ctx.victim()), ctx.finalDamage())),
        setFinalDamage(dividedBy(ctx.finalDamage(), MAX_HEALTH / 10)),
        send(ctx.victim(), fmt("health: ", healthLeft(ctx.victim()))),
      ),
    ],
    { victim: "player", priority: "highest" },
  ),

  // /vhit <hearts>: every hit takes exactly this much.
  command("vhit", "number", [
    set(finalHit(player()), argument(1)),
    send(player(), fmt("hit: ", argument(1))),
  ]),
  onDamage(
    (ctx) => [
      when(
        isSet(finalHit(ctx.victim())),
        send(ctx.victim(), fmt("hit: ", ctx.damageAmount(), " -> ", ctx.finalDamage())),
        setFinalDamage(asNum(finalHit(ctx.victim()))),
        // It no longer matters what anybody does to the damage.
        setDamage(ctx.damageAmount()),
        send(ctx.victim(), fmt("hit: takes ", ctx.finalDamage())),
      ),
    ],
    { victim: "player", priority: "low" },
  ),

  // /vtired <true|false>: nobody who is tired starts to sprint.
  command("vtired", "boolean", [
    set(tired(player()), argument(1)),
    send(player(), fmt("tired: ", argument(1))),
  ]),
  onToggleSprint((ctx) => [
    when(
      isSet(tired(ctx.player())),
      ifElse(
        ctx.sprintStarts(),
        [send(ctx.player(), "sprint: starts")],
        [send(ctx.player(), "sprint: ends")],
      ),
      // The server has not changed it yet.
      sprinting,
      when(equals(tired(ctx.player()), true), cancelEvent()),
    ),
  ]),
  command("vsprint", null, [sprinting]),

  // /vspeed <modifier> <true|false>, and /vspeed none true to only read.
  command(
    "vspeed",
    [cmdArg("text"), cmdArg("boolean")],
    [
      ...Object.entries(MODIFIERS).map(([name, [operation, amount]]) =>
        when(
          equals(argument(1), name),
          ifElse(
            equals(argument(2), true),
            [setAttributeModifier(player(), "movement speed", name, operation, amount)],
            [removeAttributeModifier(player(), "movement speed", name)],
          ),
        ),
      ),
      speed,
    ],
  ),
  // The same name again: 0.2 takes the place of 0.1.
  command("vboots", "number", [
    setAttributeModifier(player(), "movement speed", "boots", "add", asNum(argument(1))),
    speed,
  ]),

  // /vbar <0 to 1> <number>: a stamina bar in place of the experience.
  command(
    "vbar",
    [cmdArg("number"), cmdArg("number")],
    [
      showExperience(player(), asNum(argument(1)), asNum(argument(2))),
      send(player(), fmt("bar: real level ", levelOf(player()))),
    ],
  ),
  command("vbarend", null, [showRealExperience(player()), send(player(), "bar: end")]),
);
