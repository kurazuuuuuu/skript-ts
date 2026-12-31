import { describe, expect, it } from "vitest";
import {
  distanceBetween,
  emit,
  isEngineOnlyScript,
  lessThan,
  localVar,
  location,
  lookAt,
  moveTo,
  onJoin,
  player,
  plus,
  script,
  send,
  set,
  setNoDamageTicks,
  setTargetOf,
  type Stmt,
  str,
  victim,
  when,
} from "../../src/index.js";
import { mobcontrolScript } from "../../examples/mobcontrol.js";
import { fixture } from "./fixture.js";

const HERE = location(0, 64, 0);
const MOB = localVar("mob");
const lines = (...body: Stmt[]): string[] =>
  emit(script(onJoin(body)))
    .trimEnd()
    .split("\n")
    .slice(1)
    .map((line) => line.replace(/^ {4}/, ""));

describe("whole sample programs (golden fixtures)", () => {
  it("mobcontrol", () => {
    expect(emit(mobcontrolScript)).toBe(fixture("mobcontrol.sk"));
    expect(isEngineOnlyScript(mobcontrolScript)).toBe(false);
  });
});

describe("steering mobs", () => {
  it("looks at entities and places of the same world only", () => {
    expect(lines(lookAt(MOB, player()), lookAt(player(), HERE))).toEqual([
      "if world of {_mob} is world of player:",
      "    make {_mob} look at player",
      "if world of player is world of location(0, 64, 0):",
      "    make player look at location(0, 64, 0)",
    ]);
  });

  it("walks with the mob's own speed unless told otherwise", () => {
    expect(
      lines(
        moveTo(MOB, HERE),
        moveTo(MOB, player(), 1.5),
        moveTo(MOB, MOB, plus(localVar("s"), 1)),
      ),
    ).toEqual([
      "make {_mob} pathfind towards location(0, 64, 0) at speed 1",
      "make {_mob} pathfind towards player at speed 1.5",
      "make {_mob} pathfind towards {_mob} at speed ({_s} + 1)",
    ]);
  });

  it("sets and clears a target, and leaves alone what a player looks at", () => {
    expect(lines(setTargetOf(MOB, player()), setTargetOf(MOB, null))).toEqual([
      "if {_mob} is not a player:",
      "    set target of {_mob} to player",
      "if {_mob} is not a player:",
      "    clear target of {_mob}",
    ]);
  });

  it("writes ticks as a timespan, which the original does not warn about", () => {
    expect(lines(setNoDamageTicks(MOB, 40), setNoDamageTicks(MOB, localVar("t")))).toEqual([
      "set invulnerability time of {_mob} to 40 ticks",
      "set invulnerability time of {_mob} to ({_t} * 1 ticks)",
    ]);
    expect(() => setNoDamageTicks(MOB, -1)).toThrow(RangeError);
  });

  it("measures distances as a number", () => {
    expect(
      lines(
        set(localVar("d"), plus(distanceBetween(MOB, player()), 1)),
        set(localVar("e"), plus(distanceBetween(MOB, localVar("o")), localVar("x"))),
        when(lessThan(distanceBetween(MOB, HERE), 5), send(player(), "near")),
      ),
    ).toEqual([
      "set {_d} to (distance between {_mob} and player + 1)",
      // Skript adds to the distance, not to the second end (measured).
      "set {_e} to (distance between {_mob} and {_o} + {_x})",
      "if distance between {_mob} and location(0, 64, 0) is less than 5:",
      '    send "near" to player',
    ]);
  });

  it("takes entities only where an entity belongs", () => {
    // @ts-expect-error -- a place cannot be attacked
    setTargetOf(MOB, HERE);
    // @ts-expect-error -- a place does not walk
    moveTo(HERE, player());
    // @ts-expect-error -- a text is no destination
    moveTo(MOB, str("spawn"));
    // @ts-expect-error -- neither is it something to look at
    lookAt(victim(), str("spawn"));
    // @ts-expect-error -- a distance has two ends
    distanceBetween(MOB);
  });
});
