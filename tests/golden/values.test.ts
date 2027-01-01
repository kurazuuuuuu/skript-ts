import { describe, expect, it } from "vitest";
import {
  bool,
  broadcast,
  call,
  contains,
  defineFunction,
  emit,
  equals,
  fmt,
  ifElse,
  num,
  onJoin,
  orElse,
  param,
  player,
  plus,
  returnValue,
  script,
  send,
  set,
  str,
  times,
  variable,
} from "../../src/index.js";
import type { BoolExpr, NumExpr, TextExpr } from "../../src/index.js";
import { literalsScript } from "../../examples/literals.js";
import { orelseScript } from "../../examples/orelse.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("literals", () => {
    expect(emit(literalsScript)).toBe(fixture("literals.sk"));
  });
});

describe("orElse: the value or its default (feedback #9)", () => {
  it("the sample is core language, not engine-only", () => {
    expect(emit(orelseScript)).toBe(fixture("orelse.sk"));
  });
  it("orElse builds the otherwise node, normalizing a literal fallback", () => {
    expect(orElse(variable("coin", player()), 0)).toEqual({
      kind: "otherwise",
      value: variable("coin", player()),
      fallback: num(0),
    });
    expect(orElse(variable("name"), "anon")).toEqual({
      kind: "otherwise",
      value: variable("name"),
      fallback: str("anon"),
    });
  });
  it("emits the parenthesized otherwise form, in strings and as an operand", () => {
    expect(emit(script(onJoin([send(player(), fmt(orElse(variable("coin"), 0)))])))).toBe(
      'on join:\n    send "%({coin} otherwise 0)%" to player\n',
    );
    expect(emit(script(onJoin([set(variable("t"), times(orElse(variable("coin"), 2), 3))])))).toBe(
      "on join:\n    set {t} to (({coin} otherwise 2) * 3)\n",
    );
  });
  it("a %-carrying literal default works in a value position but is refused inside a message", () => {
    expect(emit(script(onJoin([set(variable("x"), orElse(variable("rate"), "50%"))])))).toBe(
      'on join:\n    set {x} to ({rate} otherwise "50%%")\n',
    );
    expect(() => emit(script(onJoin([broadcast(fmt(orElse(variable("rate"), "50%")))])))).toThrow(
      /cannot be embedded in a message/,
    );
    expect(() =>
      emit(script(onJoin([broadcast(fmt(orElse(variable("rate"), fmt("guest ", player()))))]))),
    ).toThrow(/cannot be embedded in a message/);
    expect(emit(script(onJoin([broadcast(fmt(orElse(variable("rate"), "plain")))])))).toBe(
      'on join:\n    broadcast "%({rate} otherwise "plain")%"\n',
    );
    // The same limit holds in a variable index (probed: the
    // generated .sk fails to load under Skript either way), so
    // the refusal is not specific to orElse.
    expect(() =>
      emit(script(onJoin([broadcast(fmt(variable("stats", fmt("total::", num(1)))))]))),
    ).toThrow(/cannot be embedded in a message/);
    expect(() => emit(script(onJoin([broadcast(fmt(variable("stats", str("a%b"))))])))).toThrow(
      /cannot be embedded in a message/,
    );
  });
  it("the result type comes from the fallback", () => {
    const needsNum = (e: NumExpr): void => void e;
    const needsText = (e: TextExpr): void => void e;
    const needsBool = (e: BoolExpr): void => void e;
    needsNum(orElse(variable("coin"), 0));
    needsNum(orElse(variable("coin"), num(0)));
    needsText(orElse(variable("name"), "anon"));
    needsText(orElse(variable("name"), str("anon")));
    needsBool(orElse(variable("flag"), true));
    // @ts-expect-error a text fallback makes a text result, not a number
    needsNum(orElse(variable("coin"), "zero"));
    // @ts-expect-error a number fallback makes a number result, not text
    needsText(orElse(variable("name"), 0));
  });
});
describe("literal auto-conversion (feedback E1)", () => {
  it("literals emit byte-identically to the explicitly wrapped forms", () => {
    const literalForm = emit(
      script(
        onJoin([
          set(variable("a"), plus(variable("x"), 1)),
          set(variable("b"), "hello"),
          set(variable("c"), true),
          ifElse(equals(variable("c"), true), [broadcast("yes")]),
          ifElse(contains(variable("b"), "ell"), [send(player(), "hi")]),
          set(variable("d"), call("f", 1, "x", false)),
        ]),
      ),
    );
    const wrappedForm = emit(
      script(
        onJoin([
          set(variable("a"), plus(variable("x"), num(1))),
          set(variable("b"), str("hello")),
          set(variable("c"), bool(true)),
          ifElse(equals(variable("c"), bool(true)), [broadcast(str("yes"))]),
          ifElse(contains(variable("b"), str("ell")), [send(player(), str("hi"))]),
          set(variable("d"), call("f", num(1), str("x"), bool(false))),
        ]),
      ),
    );
    expect(literalForm).toBe(wrappedForm);
  });
  it("a literal param default emits like the wrapped default", () => {
    expect(
      emit(
        script(
          defineFunction("g", [param("a", "number", 7), param("b", "text", "x")], "number", [
            returnValue(1),
          ]),
        ),
      ),
    ).toBe('function g(a: number = 7, b: text = "x") :: number:\n    return 1\n');
  });
});
