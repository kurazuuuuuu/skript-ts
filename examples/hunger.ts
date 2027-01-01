import type { Cond, Expr, Script } from "../src/index.js";
import {
  and,
  argument,
  asNum,
  cancelEvent,
  command,
  equals,
  exhaustionOf,
  fmt,
  ifElse,
  isGliding,
  isInWater,
  isRiding,
  isSet,
  isSprinting,
  memoryVar,
  nutritionOf,
  onExhaust,
  onFoodChange,
  onRegain,
  or,
  player,
  script,
  send,
  set,
  setExhaustion,
  setRegainAmount,
  setSaturation,
  times,
  toolOf,
  typeOf,
  when,
} from "../src/index.js";

// Food and regained health that the script decides about (engine-only; the
// build emits only hunger.ir.json). It does nothing to a player who has not
// used /hmode.

/** "watch" only tells what happens, "tired" keeps health from food, "own" keeps the hunger, too. */
const mode = (who: Expr) => memoryVar("hunger-mode", who);
const healing = (who: Expr) => memoryVar("hunger-healing", who);

/** What a player does, as far as a script may want to forbid it while they rest. */
const DOING: Record<string, Cond> = {
  sprints: isSprinting(player()),
  glides: isGliding(player()),
  swims: isInWater(player()),
  rides: isRiding(player()),
};

export const hungerScript: Script = script(
  command("hmode", "text", [
    set(mode(player()), argument(1)),
    send(player(), fmt("mode: ", argument(1))),
  ]),

  // Full players get no health back from it. Potions still heal: twice as
  // much after /hpotion 2.
  onRegain((ctx) => [
    when(
      isSet(mode(ctx.player())),
      send(ctx.player(), fmt("regain: ", ctx.regainAmount(), " from ", ctx.regainReason())),
      when(
        and(equals(ctx.regainReason(), "magic"), isSet(healing(ctx.player()))),
        setRegainAmount(times(ctx.regainAmount(), asNum(healing(ctx.player())))),
        send(ctx.player(), fmt("regain: now ", ctx.regainAmount())),
      ),
      when(
        and(
          equals(ctx.regainReason(), "satiated"),
          or(equals(mode(ctx.player()), "tired"), equals(mode(ctx.player()), "own")),
        ),
        cancelEvent(),
      ),
    ),
  ]),
  command("hpotion", "number", [
    set(healing(player()), argument(1)),
    send(player(), fmt("potion: ", argument(1))),
  ]),

  // The health costs food, also when it is not given.
  onExhaust(
    (ctx) => [
      when(
        isSet(mode(ctx.player())),
        send(ctx.player(), "exhaust: regen"),
        when(equals(mode(ctx.player()), "own"), cancelEvent()),
      ),
    ],
    { reason: "regen" },
  ),
  onExhaust((ctx) => [when(isSet(mode(ctx.player())), send(ctx.player(), "exhaust: fight"))], {
    reason: ["attack", "damaged"],
  }),
  // /htired <number>: as tired as this, with nothing but food left to lose.
  command("htired", "number", [
    setSaturation(player(), 0),
    setExhaustion(player(), asNum(argument(1))),
    send(player(), fmt("tired: ", exhaustionOf(player()))),
  ]),
  command("hhow", null, [send(player(), fmt("tired: ", exhaustionOf(player())))]),

  onFoodChange((ctx) => [
    when(
      isSet(mode(ctx.player())),
      ifElse(
        ctx.eatingFood(),
        [
          ifElse(
            isSet(ctx.eventItem()),
            [
              send(
                ctx.player(),
                fmt("food: ", ctx.foodChange(), " from ", typeOf(ctx.eventItem())),
              ),
            ],
            [send(ctx.player(), fmt("food: ", ctx.foodChange(), " eating"))],
          ),
        ],
        [send(ctx.player(), fmt("food: ", ctx.foodChange()))],
      ),
      when(equals(mode(ctx.player()), "own"), cancelEvent()),
    ),
  ]),
  // /hfood: how much the item in the hand fills.
  command("hfood", null, [
    ifElse(
      isSet(nutritionOf(toolOf(player()))),
      [send(player(), fmt("fills: ", nutritionOf(toolOf(player()))))],
      [send(player(), "fills: not food")],
    ),
  ]),

  command("hdoing", null, [
    ...Object.entries(DOING).map(([name, is]) => when(is, send(player(), `doing: ${name}`))),
    send(player(), "doing: that is all"),
  ]),
);
