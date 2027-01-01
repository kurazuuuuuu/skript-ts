import { describe, expect, it } from "vitest";
import type { Cond } from "../../src/index.js";
import {
  chance,
  localVar,
  add,
  and,
  argument,
  broadcast,
  emit,
  equals,
  every,
  fmt,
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
  script,
  send,
  str,
  variable,
  wait,
  whileLoop,
} from "../../src/index.js";
import { whileLogicScript } from "../../examples/whilelogic.js";
import { fixture } from "./fixture.js";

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
  it("and / or / not in a while head become a list of booleans", () => {
    const head = (cond: Cond): string =>
      emit(script(onJoin([whileLoop(cond, [broadcast(str("x"))])])))
        .split("\n")[1]!
        .trim();
    const [a, b, c] = ["a", "b", "c"].map((name) => equals(localVar(name), 1)) as [
      Cond,
      Cond,
      Cond,
    ];
    expect(head(and(a, b))).toBe("while ((whether {_a} is 1) and (whether {_b} is 1)) is true:");
    expect(head(or(a, b, not(c)))).toBe(
      "while ((whether {_a} is 1) or (whether {_b} is 1) or (whether {_c} is not 1)) is true:",
    );
    expect(head(and(or(a, b), c))).toBe(
      "while ((whether ((whether {_a} is 1) or (whether {_b} is 1)) is true) and (whether {_c} is 1)) is true:",
    );
    // The negation goes into the operands: "(...) is false" would mean "one of them is false".
    expect(head(not(and(a, not(b))))).toBe(
      "while ((whether {_a} is not 1) or (whether {_b} is 1)) is true:",
    );
    expect(head(not(or(a, and(b, c))))).toBe(
      "while ((whether {_a} is not 1) and (whether ((whether {_b} is not 1) or (whether {_c} is not 1)) is true)) is true:",
    );
    expect(head(not(not(a)))).toBe("while {_a} is 1:");
    expect(head(and(a, not(chance(localVar("p")))))).toBe(
      "while ((whether {_a} is 1) and (whether (whether chance of {_p}) is false)) is true:",
    );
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

describe("whilelogic.ts", () => {
  it("the sample program", () => {
    expect(emit(whileLogicScript)).toBe(fixture("whilelogic.sk"));
  });
});
