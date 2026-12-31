import { describe, expect, it } from "vitest";
import {
  and,
  argument,
  bool,
  broadcast,
  call,
  chatMessage,
  emit,
  equals,
  greaterOrEqual,
  greaterThan,
  hasPermission,
  ifElse,
  isEngineOnlyScript,
  isOp,
  lessOrEqual,
  lessThan,
  localVar,
  not,
  notEquals,
  num,
  onJoin,
  or,
  player,
  plus,
  script,
  stopIf,
  str,
  unless,
  variable,
  when,
  whileLoop,
} from "../../src/index.js";
import { logicScript } from "../../examples/logic.js";
import { boolcondScript } from "../../examples/boolcond.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("logic", () => {
    expect(emit(logicScript)).toBe(fixture("logic.sk"));
  });
  it("boolcond", () => {
    expect(emit(boolcondScript)).toBe(fixture("boolcond.sk"));
  });
});

describe("comparisons (phase 11)", () => {
  const wrap = (cond: Parameters<typeof ifElse>[0], elseBody?: Parameters<typeof ifElse>[2]) =>
    emit(script(onJoin([ifElse(cond, [broadcast(str("y"))], elseBody)])));
  it("equals / notEquals over text and numbers", () => {
    expect(wrap(equals(chatMessage(), str("ping")))).toBe(
      'on join:\n    if message is "ping":\n        broadcast "y"\n',
    );
    expect(wrap(notEquals(variable("count"), num(0)))).toBe(
      'on join:\n    if {count} is not 0:\n        broadcast "y"\n',
    );
  });
  it("ordering comparisons", () => {
    expect(wrap(greaterThan(variable("count"), num(5)))).toBe(
      'on join:\n    if {count} is greater than 5:\n        broadcast "y"\n',
    );
    expect(wrap(greaterOrEqual(argument(1), num(100)))).toBe(
      'on join:\n    if arg-1 is greater than or equal to 100:\n        broadcast "y"\n',
    );
    expect(wrap(lessThan(variable("count"), num(5)))).toBe(
      'on join:\n    if {count} is less than 5:\n        broadcast "y"\n',
    );
    expect(wrap(lessOrEqual(variable("count"), num(5)))).toBe(
      'on join:\n    if {count} is less than or equal to 5:\n        broadcast "y"\n',
    );
  });
  it("an arithmetic operand is parenthesized", () => {
    expect(wrap(equals(plus(variable("count"), num(1)), num(5)))).toBe(
      'on join:\n    if ({count} + 1) is 5:\n        broadcast "y"\n',
    );
  });
});

describe("logic conditions lower to control flow (phase 11)", () => {
  const y = [broadcast(str("y"))];
  const n = [broadcast(str("n"))];
  it("and without else nests the second check", () => {
    expect(
      emit(script(onJoin([ifElse(and(isOp(player()), hasPermission(player(), "a.b")), y)]))),
    ).toBe(
      'on join:\n    if player is op:\n        if player has permission "a.b":\n            broadcast "y"\n',
    );
  });
  it("and with else duplicates the else branch", () => {
    expect(
      emit(
        script(
          onJoin([ifElse(and(equals(variable("a"), num(1)), equals(variable("b"), num(2))), y, n)]),
        ),
      ),
    ).toBe(
      'on join:\n    if {a} is 1:\n        if {b} is 2:\n            broadcast "y"\n        else:\n            broadcast "n"\n    else:\n        broadcast "n"\n',
    );
  });
  it("or with else nests the second check in the else branch", () => {
    expect(
      emit(
        script(
          onJoin([ifElse(or(equals(variable("a"), num(1)), equals(variable("b"), num(2))), y, n)]),
        ),
      ),
    ).toBe(
      'on join:\n    if {a} is 1:\n        broadcast "y"\n    else:\n        if {b} is 2:\n            broadcast "y"\n        else:\n            broadcast "n"\n',
    );
  });
  it("not over a leaf uses the native negated form when there is no else", () => {
    expect(emit(script(onJoin([ifElse(not(isOp(player())), y)])))).toBe(
      'on join:\n    if player is not op:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([ifElse(not(greaterThan(variable("a"), num(5))), y)])))).toBe(
      'on join:\n    if {a} is not greater than 5:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([ifElse(not(hasPermission(player(), "a.b")), y)])))).toBe(
      'on join:\n    if player does not have permission "a.b":\n        broadcast "y"\n',
    );
  });
  it("not with an else swaps the branches", () => {
    expect(emit(script(onJoin([ifElse(not(isOp(player())), y, n)])))).toBe(
      'on join:\n    if player is op:\n        broadcast "n"\n    else:\n        broadcast "y"\n',
    );
  });
  it("not over and applies De Morgan", () => {
    expect(
      emit(script(onJoin([ifElse(not(and(isOp(player()), equals(variable("a"), num(1)))), y)]))),
    ).toBe(
      'on join:\n    if player is op:\n        if {a} is not 1:\n            broadcast "y"\n    else:\n        broadcast "y"\n',
    );
  });
  it("double negation collapses", () => {
    expect(emit(script(onJoin([ifElse(not(not(isOp(player()))), y)])))).toBe(
      'on join:\n    if player is op:\n        broadcast "y"\n',
    );
  });
  it("three-way and folds into nested checks", () => {
    expect(
      emit(
        script(
          onJoin([
            ifElse(
              and(
                equals(variable("a"), num(1)),
                equals(variable("b"), num(2)),
                equals(variable("c"), num(3)),
              ),
              y,
            ),
          ]),
        ),
      ),
    ).toBe(
      'on join:\n    if {a} is 1:\n        if {b} is 2:\n            if {c} is 3:\n                broadcast "y"\n',
    );
  });
});

describe("boolean expressions as conditions (feedback E3/E4)", () => {
  const y = [broadcast(str("y"))];
  const n = [broadcast(str("n"))];
  it("a boolean variable lowers to `is true` in an if head, with and without else", () => {
    expect(emit(script(onJoin([ifElse(localVar("t"), y)])))).toBe(
      'on join:\n    if {_t} is true:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([ifElse(variable("flag"), y, n)])))).toBe(
      'on join:\n    if {flag} is true:\n        broadcast "y"\n    else:\n        broadcast "n"\n',
    );
  });
  it("a boolean-returning function call lowers to `is true`", () => {
    expect(emit(script(onJoin([ifElse(call("pbool", bool(true)), y)])))).toBe(
      'on join:\n    if pbool(true) is true:\n        broadcast "y"\n',
    );
  });
  it("a boolean expression heads a while loop as `is true`", () => {
    expect(emit(script(onJoin([whileLoop(localVar("go"), y)])))).toBe(
      'on join:\n    while {_go} is true:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([whileLoop(call("pbool", bool(true)), y)])))).toBe(
      'on join:\n    while pbool(true) is true:\n        broadcast "y"\n',
    );
  });
  it("and / or / not accept boolean expressions", () => {
    expect(emit(script(onJoin([ifElse(and(localVar("a"), localVar("b")), y)])))).toBe(
      'on join:\n    if {_a} is true:\n        if {_b} is true:\n            broadcast "y"\n',
    );
    expect(emit(script(onJoin([ifElse(or(localVar("a"), bool(false)), y, n)])))).toBe(
      'on join:\n    if {_a} is true:\n        broadcast "y"\n    else:\n        if false is true:\n            broadcast "y"\n        else:\n            broadcast "n"\n',
    );
    expect(emit(script(onJoin([ifElse(not(localVar("f")), y)])))).toBe(
      'on join:\n    if {_f} is not true:\n        broadcast "y"\n',
    );
  });
  it("when is ifElse sugar over a CondLike", () => {
    expect(emit(script(onJoin([when(localVar("t"), broadcast(str("y")))])))).toBe(
      'on join:\n    if {_t} is true:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([when(isOp(player()), broadcast(str("y")))])))).toBe(
      'on join:\n    if player is op:\n        broadcast "y"\n',
    );
  });
  it("unless lowers through not(), not an empty-then if/else", () => {
    expect(emit(script(onJoin([unless(localVar("f"), broadcast(str("y")))])))).toBe(
      'on join:\n    if {_f} is not true:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([unless(isOp(player()), broadcast(str("y")))])))).toBe(
      'on join:\n    if player is not op:\n        broadcast "y"\n',
    );
  });
  it("stopIf is an if holding only a stop", () => {
    expect(emit(script(onJoin([stopIf(localVar("t")), broadcast(str("after"))])))).toBe(
      'on join:\n    if {_t} is true:\n        stop\n    broadcast "after"\n',
    );
    expect(emit(script(onJoin([stopIf(equals(variable("a"), num(1)))])))).toBe(
      "on join:\n    if {a} is 1:\n        stop\n",
    );
  });
  it("the sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(boolcondScript)).toBe(false);
  });
});

describe("api guards", () => {
  it("and()/or() reject fewer than two conditions", () => {
    expect(() => and(isOp(player()))).toThrow(RangeError);
    expect(() => or()).toThrow(RangeError);
  });
});
