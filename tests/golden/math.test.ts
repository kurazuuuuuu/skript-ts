import { describe, expect, it } from "vitest";
import {
  broadcast,
  chance,
  dividedBy,
  emit,
  abs,
  ceil,
  floor,
  fmt,
  ifElse,
  isEngineOnlyScript,
  max,
  min,
  minus,
  not,
  num,
  onJoin,
  player,
  plus,
  randomInteger,
  randomNumber,
  remainder,
  round,
  script,
  send,
  set,
  sqrt,
  str,
  times,
  variable,
  whileLoop,
} from "../../src/index.js";
import { mathScript } from "../../examples/math.js";
import { randomScript } from "../../examples/random.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("math", () => {
    expect(emit(mathScript)).toBe(fixture("math.sk"));
  });
  it("random", () => {
    expect(emit(randomScript)).toBe(fixture("random.sk"));
  });
});

describe("randomness (phase 28)", () => {
  const y = [broadcast(str("y"))];
  const n = [broadcast(str("n"))];
  it("the sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(randomScript)).toBe(false);
  });
  it("draws emit in value position and inside strings", () => {
    expect(emit(script(onJoin([set(variable("v"), randomInteger(num(1), num(6)))])))).toBe(
      "on join:\n    set {v} to random integer between 1 and 6\n",
    );
    expect(
      emit(script(onJoin([set(variable("v"), randomNumber(variable("lo"), variable("hi")))]))),
    ).toBe("on join:\n    set {v} to random number between {lo} and {hi}\n");
    expect(emit(script(onJoin([broadcast(fmt("roll ", randomInteger(num(1), num(6))))])))).toBe(
      'on join:\n    broadcast "roll %random integer between 1 and 6%"\n',
    );
  });
  it("chance emits the fraction as a plain number", () => {
    expect(emit(script(onJoin([ifElse(chance(num(0.5)), y)])))).toBe(
      'on join:\n    if chance of 0.5:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([ifElse(chance(variable("p")), y)])))).toBe(
      'on join:\n    if chance of {p}:\n        broadcast "y"\n',
    );
  });
  it("not(chance) with an else swaps the branches", () => {
    expect(emit(script(onJoin([ifElse(not(chance(num(0.5))), y, n)])))).toBe(
      'on join:\n    if chance of 0.5:\n        broadcast "n"\n    else:\n        broadcast "y"\n',
    );
  });
  it("not(chance) without an else has no .sk form and throws", () => {
    expect(() => emit(script(onJoin([ifElse(not(chance(num(0.5))), y)])))).toThrow(
      /no negated \.sk form/,
    );
  });
  it("chance heads a while loop, and so does its negation", () => {
    expect(emit(script(onJoin([whileLoop(chance(num(0.5)), [broadcast(str("tick"))])])))).toBe(
      'on join:\n    while chance of 0.5:\n        broadcast "tick"\n',
    );
    expect(emit(script(onJoin([whileLoop(not(chance(num(0.5))), y)])))).toContain(
      "    while (whether (whether chance of 0.5) is false) is true:\n",
    );
  });
});

describe("arithmetic expressions (phase 11)", () => {
  it("four operations and remainder in value position", () => {
    expect(emit(script(onJoin([set(variable("a"), plus(num(1), num(2)))])))).toBe(
      "on join:\n    set {a} to (1 + 2)\n",
    );
    expect(emit(script(onJoin([set(variable("a"), minus(num(5), num(3)))])))).toBe(
      "on join:\n    set {a} to (5 - 3)\n",
    );
    expect(emit(script(onJoin([set(variable("a"), times(num(3), num(4)))])))).toBe(
      "on join:\n    set {a} to (3 * 4)\n",
    );
    expect(emit(script(onJoin([set(variable("a"), dividedBy(num(7), num(2)))])))).toBe(
      "on join:\n    set {a} to (7 / 2)\n",
    );
    expect(emit(script(onJoin([set(variable("a"), remainder(num(7), num(3)))])))).toBe(
      "on join:\n    set {a} to mod(7, 3)\n",
    );
  });
  it("nesting parenthesizes every level", () => {
    expect(emit(script(onJoin([set(variable("a"), times(plus(num(1), num(2)), num(3)))])))).toBe(
      "on join:\n    set {a} to ((1 + 2) * 3)\n",
    );
    expect(
      emit(script(onJoin([set(variable("a"), remainder(plus(num(7), num(1)), num(3)))]))),
    ).toBe("on join:\n    set {a} to mod((7 + 1), 3)\n");
  });
  it("arithmetic embeds in format strings", () => {
    expect(emit(script(onJoin([broadcast(fmt("total: ", plus(variable("a"), num(1))))])))).toBe(
      'on join:\n    broadcast "total: %({a} + 1)%"\n',
    );
  });
});

describe("math functions (phase 29)", () => {
  it("emit as Skript's built-in function calls", () => {
    expect(
      emit(
        script(
          onJoin([
            send(
              player(),
              fmt(
                "f=",
                floor(num(2.5)),
                ", c=",
                ceil(num(2.5)),
                ", r=",
                round(num(-2.5)),
                ", r2=",
                round(num(2.675), num(2)),
                ", a=",
                abs(num(-0.5)),
                ", s=",
                sqrt(num(16)),
                ", lo=",
                min(num(3), num(1), num(2)),
                ", hi=",
                max(num(3)),
              ),
            ),
          ]),
        ),
      ),
    ).toBe(
      'on join:\n    send "f=%floor(2.5)%, c=%ceil(2.5)%, r=%round(-2.5)%, r2=%round(2.675, 2)%, a=%abs(-0.5)%, s=%sqrt(16)%, lo=%min(3, 1, 2)%, hi=%max(3)%" to player\n',
    );
  });
  it("nest inside arithmetic and other math calls", () => {
    expect(
      emit(script(onJoin([send(player(), fmt("v=", plus(floor(sqrt(num(10))), num(1))))]))),
    ).toBe('on join:\n    send "v=%(floor(sqrt(10)) + 1)%" to player\n');
  });
  it("min and max reject zero arguments, as Skript's parser does", () => {
    expect(() => min()).toThrow(RangeError);
    expect(() => max()).toThrow(RangeError);
  });
  it("the math sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(mathScript)).toBe(false);
  });
});
