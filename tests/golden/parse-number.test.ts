import { describe, expect, it } from "vitest";
import {
  asNum,
  broadcast,
  emit,
  fmt,
  isSet,
  localVar,
  lowerCase,
  not,
  onJoin,
  parseNumber,
  plus,
  script,
  set,
  setHealth,
  player,
  when,
} from "../../src/index.js";
import { parseNumberScript } from "../../examples/parsenumber.js";
import { fixture } from "./fixture.js";

describe("parseNumber", () => {
  it("stands in parentheses, so it can be a part of anything", () => {
    const n = parseNumber(localVar("t"));
    expect(
      emit(
        script(
          onJoin([
            set(localVar("n"), plus(n, 1)),
            broadcast(fmt(parseNumber(lowerCase(localVar("t"))))),
            when(not(isSet(n)), broadcast("no number")),
          ]),
        ),
      ),
    ).toBe(
      [
        "on join:",
        "    set {_n} to (({_t} parsed as number) + 1)",
        '    broadcast "%({_t} in lowercase parsed as number)%"',
        "    if ({_t} parsed as number) is not set:",
        '        broadcast "no number"',
        "",
      ].join("\n"),
    );
    // @ts-expect-error it may have no value: test it with isSet(), then say so with asNum()
    setHealth(player(), n);
    setHealth(player(), asNum(n));
  });

  it("the sample program", () => {
    expect(emit(parseNumberScript)).toBe(fixture("parsenumber.sk"));
  });
});
