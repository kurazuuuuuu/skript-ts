import { describe, expect, it } from "vitest";
import {
  add,
  bool,
  broadcast,
  call,
  callStmt,
  defineFn,
  defineFunction,
  emit,
  equals,
  fmt,
  ifElse,
  listVar,
  localList,
  localVar,
  num,
  onJoin,
  param,
  player,
  returnValue,
  script,
  send,
  set,
  stopTrigger,
  str,
  typeOf,
  variable,
} from "../../src/index.js";
import { functionsScript } from "../../examples/functions.js";
import { announceXp, fnHandlesScript, mmoXp, totalXp } from "../../examples/fnhandles.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("functions", () => {
    expect(emit(functionsScript)).toBe(fixture("functions.sk"));
  });
});

describe("gameplay events (phase 14)", () => {
  it("block, item and entity function parameter types", () => {
    expect(
      emit(
        script(
          defineFunction(
            "lbl",
            [param("b", "block"), param("i", "item"), param("e", "entity")],
            "object",
            [returnValue(typeOf(localVar("b")))],
          ),
        ),
      ),
    ).toBe("function lbl(b: block, i: item, e: entity) :: object:\n    return type of {_b}\n");
    expect(() => param("x", "itemtype" as never)).toThrow(RangeError);
  });
});

describe("custom functions (phase 13)", () => {
  it("definition with a return type and a default", () => {
    expect(
      emit(
        script(
          defineFunction("f", [param("a", "number"), param("b", "text", str("x"))], "text", [
            returnValue(localVar("b")),
          ]),
        ),
      ),
    ).toBe('function f(a: number, b: text = "x") :: text:\n    return {_b}\n');
  });
  it("void definition without parameters", () => {
    expect(emit(script(defineFunction("g", [], null, [broadcast(str("y"))])))).toBe(
      'function g():\n    broadcast "y"\n',
    );
  });
  it("plural parameter definition", () => {
    expect(
      emit(script(defineFunction("h", [param("ns", "numbers")], "number", [returnValue(num(0))]))),
    ).toBe("function h(ns: numbers) :: number:\n    return 0\n");
  });
  it("call as an expression, a nested call, and a bare call statement", () => {
    expect(
      emit(
        script(onJoin([set(variable("x"), call("f", num(1), call("g", num(2)))), callStmt("h")])),
      ),
    ).toBe("on join:\n    set {x} to f(1, g(2))\n    h()\n");
  });
  it("call interpolated in a string, with a text literal argument", () => {
    expect(emit(script(onJoin([send(player(), fmt("r=", call("greet", str("World"))))])))).toBe(
      'on join:\n    send "r=%greet("World")%" to player\n',
    );
  });
  it("send accepts a bare call as the message", () => {
    expect(emit(script(onJoin([send(player(), call("greet", str("x")))])))).toBe(
      'on join:\n    send greet("x") to player\n',
    );
  });
  it("local variables and local lists", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("v"), num(1)),
            set(localList("l"), variable("src")),
            set(variable("dst"), localList("l")),
            add(localVar("v", player()), num(2)),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n    set {_v} to 1\n    set {_l::*} to {src}\n    set {dst} to {_l::*}\n    add 2 to {_v::%player%}\n",
    );
  });
  it("return and stop", () => {
    expect(
      emit(
        script(
          defineFunction("k", [], "number", [
            ifElse(equals(variable("a"), num(1)), [stopTrigger()]),
            returnValue(num(3)),
          ]),
        ),
      ),
    ).toBe("function k() :: number:\n    if {a} is 1:\n        stop\n    return 3\n");
  });
  it("api guards: defineFunction and param validation", () => {
    expect(() => defineFunction("bad name", [], null, [])).toThrow(RangeError);
    expect(() => defineFunction("ok", [], "integer" as never, [])).toThrow(RangeError);
    expect(() => param("x", "integer" as never)).toThrow(RangeError);
    expect(() => param("1x", "number")).toThrow(RangeError);
    expect(() =>
      defineFunction("two", [param("a", "numbers"), param("b", "number")], null, []),
    ).toThrow(RangeError);
    expect(() => call("bad name")).toThrow(RangeError);
    expect(() => localVar("")).toThrow(RangeError);
  });
});

describe("typed function handles (feedback E2)", () => {
  it("the fnhandles sample matches the golden fixture", () => {
    expect(emit(fnHandlesScript)).toBe(fixture("fnhandles.sk"));
  });
  it("script() unwraps handles to their definitions", () => {
    // Handles passed to script() land in the body as the plain
    // TopLevel definitions defineFunction would have produced.
    expect(fnHandlesScript.body.slice(0, 3).map((t) => t.kind)).toEqual([
      "function",
      "function",
      "function",
    ]);
    expect(emit(script(mmoXp))).toBe(emit(script(mmoXp.definition)));
    expect(mmoXp.definition.kind).toBe("function");
  });
  it("handle calls build the same nodes as call() / callStmt()", () => {
    expect(mmoXp(player(), str("hi"))).toEqual(call("mmoXp", player(), str("hi")));
    // (.stmt is compared through emit: both callStmt nodes carry a
    // source loc, which legitimately differs between call sites.)
    expect(emit(script(onJoin([announceXp.stmt(player(), num(1), bool(false))])))).toBe(
      emit(script(onJoin([callStmt("announceXp", player(), num(1), bool(false))]))),
    );
  });
  it("JS primitives are normalized by the declared parameter kind", () => {
    expect(emit(script(onJoin([set(variable("x"), mmoXp(player(), "hi"))])))).toBe(
      'on join:\n    set {x} to mmoXp(player, "hi")\n',
    );
    expect(emit(script(onJoin([announceXp.stmt(player(), 25, true)])))).toBe(
      "on join:\n    announceXp(player, 25, true)\n",
    );
  });
  it("a plural parameter flattens an array argument, and passes a single expression through", () => {
    expect(emit(script(onJoin([set(variable("x"), totalXp([num(1), num(2)]))])))).toBe(
      "on join:\n    set {x} to totalXp(1, 2)\n",
    );
    expect(emit(script(onJoin([set(variable("x"), totalXp(listVar("bonus")))])))).toBe(
      "on join:\n    set {x} to totalXp({bonus::*})\n",
    );
  });
  it("handle calls validate arity and argument kinds at runtime", () => {
    // The casts simulate a plain-JS caller bypassing the types.
    const looseCall = mmoXp as unknown as (...args: unknown[]) => unknown;
    expect(() => looseCall(player())).toThrow(RangeError);
    expect(() => looseCall(player(), "x", "extra")).toThrow(RangeError);
    expect(() => looseCall("Steve", "x")).toThrow(RangeError);
    const looseStmt = announceXp.stmt.bind(announceXp) as unknown as (
      ...args: unknown[]
    ) => unknown;
    expect(() => looseStmt(player(), "25", true)).toThrow(RangeError);
    expect(() => looseStmt(player(), 25)).toThrow(RangeError);
  });
  it("trailing default parameters may be omitted at runtime", () => {
    const withDefault = defineFn(
      "withDefault",
      [param("a", "number"), param("b", "number", num(7))],
      "number",
      [returnValue(localVar("a"))],
    );
    const looseCall = withDefault as unknown as (...args: unknown[]) => unknown;
    expect(emit(script(onJoin([set(variable("x"), looseCall(num(1)) as never)])))).toBe(
      "on join:\n    set {x} to withDefault(1)\n",
    );
    expect(() => looseCall()).toThrow(RangeError);
  });
  it("defineFn reuses defineFunction's validation", () => {
    expect(() => defineFn("bad name", [], null, [])).toThrow(RangeError);
    expect(() => defineFn("two", [param("a", "numbers"), param("b", "number")], null, [])).toThrow(
      RangeError,
    );
  });
});
