import { describe, expect, it } from "vitest";
import {
  add,
  and,
  argument,
  broadcast,
  emit,
  equals,
  every,
  fmt,
  isOp,
  lessThan,
  loopPlayer,
  loopPlayers,
  loopRange,
  loopTimes,
  loopValue,
  not,
  num,
  onJoin,
  or,
  player,
  script,
  send,
  str,
  variable,
  wait,
  whileLoop,
} from "../../src/index.js";

describe("conditions and control flow", () => {
  it("loop all players exposes loop-player", () => {
    expect(emit(script(onJoin([loopPlayers([send(loopPlayer(), str("hi"))])])))).toBe(
      'on join:\n    loop all players:\n        send "hi" to loop-player\n',
    );
  });
});

describe("loops, while and wait (phase 12)", () => {
  it("times loop and range loop", () => {
    expect(emit(script(onJoin([loopTimes(num(3), [broadcast(str("x"))])])))).toBe(
      'on join:\n    loop 3 times:\n        broadcast "x"\n',
    );
    expect(emit(script(onJoin([loopTimes(argument(1), [broadcast(str("x"))])])))).toBe(
      'on join:\n    loop arg-1 times:\n        broadcast "x"\n',
    );
    expect(
      emit(script(onJoin([loopRange(num(2), num(4), [broadcast(fmt("v=", loopValue()))])]))),
    ).toBe('on join:\n    loop numbers from 2 to 4:\n        broadcast "v=%loop-value%"\n');
  });
  it("while with a leaf condition and with not(leaf)", () => {
    expect(
      emit(
        script(onJoin([whileLoop(lessThan(variable("n"), num(3)), [add(variable("n"), num(1))])])),
      ),
    ).toBe("on join:\n    while {n} is less than 3:\n        add 1 to {n}\n");
    expect(
      emit(
        script(
          onJoin([whileLoop(not(equals(variable("n"), num(3))), [add(variable("n"), num(1))])]),
        ),
      ),
    ).toBe("on join:\n    while {n} is not 3:\n        add 1 to {n}\n");
  });
  it("wait in each unit", () => {
    expect(emit(script(onJoin([wait(num(20), "ticks")])))).toBe("on join:\n    wait 20 ticks\n");
    expect(emit(script(onJoin([wait(num(2), "seconds")])))).toBe("on join:\n    wait 2 seconds\n");
    expect(emit(script(onJoin([wait(num(1), "minutes")])))).toBe("on join:\n    wait 1 minutes\n");
    expect(emit(script(onJoin([wait(variable("delay"), "seconds")])))).toBe(
      "on join:\n    wait {delay} seconds\n",
    );
  });
});

describe("api guards", () => {
  it("whileLoop rejects composite conditions", () => {
    expect(() => whileLoop(and(isOp(player()), equals(variable("a"), num(1))), [])).toThrow(
      RangeError,
    );
    expect(() => whileLoop(or(isOp(player()), isOp(player())), [])).toThrow(RangeError);
    expect(() => whileLoop(not(and(isOp(player()), isOp(player()))), [])).toThrow(RangeError);
    expect(() => whileLoop(not(not(isOp(player()))), [])).toThrow(RangeError);
  });
});

describe("world operations and periodical events (phase 18)", () => {
  it("periodical headers in each unit, fractional amounts included", () => {
    const body = [broadcast(str("x"))];
    expect(emit(script(every(3, "seconds", body)))).toBe('every 3 seconds:\n    broadcast "x"\n');
    expect(emit(script(every(2.5, "seconds", body)))).toBe(
      'every 2.5 seconds:\n    broadcast "x"\n',
    );
    expect(emit(script(every(40, "ticks", body)))).toBe('every 40 ticks:\n    broadcast "x"\n');
    expect(emit(script(every(1, "minutes", body)))).toBe('every 1 minutes:\n    broadcast "x"\n');
  });
});
