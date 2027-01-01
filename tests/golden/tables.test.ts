import { describe, expect, it } from "vitest";
import {
  broadcast,
  command,
  defineFn,
  emit,
  equals,
  fmt,
  ifElse,
  isEngineOnlyScript,
  localVar,
  num,
  onJoin,
  param,
  returnValue,
  script,
  set,
  str,
  table,
  toIr,
  variable,
} from "../../src/index.js";
import type { BoolExpr, NumExpr, TextExpr } from "../../src/index.js";
import { tableScript } from "../../examples/table.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("table", () => {
    expect(emit(tableScript)).toBe(fixture("table.sk"));
  });
  it("the sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(tableScript)).toBe(false);
  });
});

describe("build-time tables (feedback #8)", () => {
  const price = table("price", { bread: 5, apple: 3 });

  it("script() accepts the handle and unwraps it to the definition", () => {
    const withHandle = script(price, command("buy", null, [broadcast(fmt(price.get("bread")))]));
    const withDef = script(
      price.definition,
      command("buy", null, [broadcast(fmt(price.get("bread")))]),
    );
    expect(emit(withHandle)).toBe(emit(withDef));
    expect(withHandle.body[0]).toMatchObject({ kind: "tableDef", name: "price" });
  });

  it("emits an on-load fill of memory variables and indexed reads", () => {
    expect(
      emit(
        script(
          price,
          onJoin([
            set(variable("a"), price.get("bread")),
            set(variable("b"), price.get(variable("want"), 0)),
          ]),
        ),
      ),
    ).toBe(
      "on load:\n" +
        "    delete {-price::*}\n" +
        "    set {-price::bread} to 5\n" +
        "    set {-price::apple} to 3\n" +
        "\n" +
        "on join:\n" +
        "    set {a} to {-price::bread}\n" +
        "    set {b} to ({-price::%{want}%} otherwise 0)\n",
    );
  });

  it("get() normalizes literal keys and keeps expression keys as they are", () => {
    expect(price.get("bread")).toEqual({
      kind: "tableGet",
      name: "price",
      key: str("bread"),
    });
    expect(price.get(5 as never)).toEqual({
      kind: "tableGet",
      name: "price",
      key: num(5),
    });
    expect(price.get(variable("want"), 0)).toEqual({
      kind: "tableGet",
      name: "price",
      key: variable("want"),
      fallback: num(0),
    });
  });

  it("the read type comes from the entry values", () => {
    const names = table("names", { stone: "Stone" });
    const flags = table("flags", { open: true });
    const needsNum = (e: NumExpr): void => void e;
    const needsText = (e: TextExpr): void => void e;
    const needsBool = (e: BoolExpr): void => void e;
    needsNum(price.get("bread"));
    needsText(names.get("stone"));
    needsBool(flags.get("open"));
    // @ts-expect-error a text table does not read as a number
    needsNum(names.get("stone"));
    // @ts-expect-error a number table does not read as text
    needsText(price.get("bread"));
  });

  it("rejects empty tables, mixed value types and non-scalar values", () => {
    expect(() => table("t", {})).toThrow(RangeError);
    expect(() => table("t", { a: 1, b: "x" } as never)).toThrow(RangeError);
    expect(() => table("t", { a: [1] } as never)).toThrow(TypeError);
    expect(() => table("t", { a: null } as never)).toThrow(TypeError);
    expect(() => table("t", { a: Number.NaN })).toThrow(RangeError);
    expect(() => table("t", { "a::b": 1 })).toThrow(RangeError);
    expect(() => table("t", { "*": 1 })).toThrow(RangeError);
    expect(() => price.get("*")).toThrow(RangeError);
    expect(() => table("t", { "a:b": 1 })).toThrow(RangeError);
    expect(() => table("t", { "a%b": 1 })).toThrow(RangeError);
    expect(() => table("t", { 'a"b': 1 })).toThrow(RangeError);
    expect(() => table("t", { " lead": 1 })).toThrow(RangeError);
    expect(() => table("t", { "": 1 })).toThrow(RangeError);
    // A control character inside a key would split the emitted line.
    expect(() => table("t", { "a\nb": 1 })).toThrow(RangeError);
    expect(() => table("t", { "a\tb": 1 })).toThrow(RangeError);
    expect(() => table("t", { "a\rb": 1 })).toThrow(RangeError);
    expect(() => price.get("a\nb")).toThrow(RangeError);
  });

  it("rejects names it cannot store under", () => {
    expect(() => table("", { a: 1 })).toThrow(RangeError);
    expect(() => table("-price", { a: 1 })).toThrow(RangeError);
    expect(() => table("a::b", { a: 1 })).toThrow(RangeError);
    expect(() => table("a b", { a: 1 })).toThrow(RangeError);
    expect(() => table("a%b", { a: 1 })).toThrow(RangeError);
    expect(() => table('a"b', { a: 1 })).toThrow(RangeError);
  });

  it("get() applies the entry-key rules to literal keys", () => {
    expect(() => price.get("a:b")).toThrow(RangeError);
    expect(() => price.get("a%b")).toThrow(RangeError);
    expect(() => price.get(" lead")).toThrow(RangeError);
    expect(() => price.get(Number.NaN)).toThrow(RangeError);
    expect(() => price.get(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("str()/fmt() literal keys take the literal-key rules and emit bare", () => {
    expect(() => price.get(str("a:b"))).toThrow(RangeError);
    expect(() => price.get(str("a%b"))).toThrow(RangeError);
    expect(() => price.get(str("a\nb"))).toThrow(RangeError);
    expect(() => price.get(fmt("a:b"))).toThrow(RangeError);
    expect(price.get(str("bread"))).toEqual(price.get("bread"));
    expect(price.get(fmt("bread"))).toEqual(price.get("bread"));
    expect(price.get(fmt("05"))).toEqual(price.get("05"));
    expect(
      emit(
        script(
          price,
          onJoin([
            broadcast(fmt("x=", price.get(fmt("bread")))),
            set(variable("b"), price.get(str("05"))),
          ]),
        ),
      ),
    ).toBe(
      "on load:\n" +
        "    delete {-price::*}\n" +
        "    set {-price::bread} to 5\n" +
        "    set {-price::apple} to 3\n" +
        "\n" +
        "on join:\n" +
        '    broadcast "x=%{-price::bread}%"\n' +
        "    set {b} to {-price::5}\n",
    );
  });

  it("numeric keys emit in canonical form on both sides", () => {
    const nums = table("nums", { "05": 1, "0.5": 2 });
    expect(
      emit(
        script(
          nums,
          onJoin([
            set(variable("a"), nums.get("05")),
            set(variable("b"), nums.get(5)),
            set(variable("c"), nums.get("0.50")),
          ]),
        ),
      ),
    ).toBe(
      "on load:\n" +
        "    delete {-nums::*}\n" +
        "    set {-nums::5} to 1\n" +
        "    set {-nums::0.5} to 2\n" +
        "\n" +
        "on join:\n" +
        "    set {a} to {-nums::5}\n" +
        "    set {b} to {-nums::5}\n" +
        "    set {c} to {-nums::0.5}\n",
    );
  });

  it("keys differing only by case (or numeric form) are a build error", () => {
    expect(() => table("t", { Bread: 1, bread: 2 })).toThrow(RangeError);
    expect(() => table("t", { Bread: 1, bread: 2 })).toThrow(/case-insensitive/);
    expect(() => table("t", { "5": 1, "05": 2 })).toThrow(RangeError);
    expect(() => table("t", { "5.0": 1, "5": 2 })).toThrow(RangeError);
  });

  it("the IR carries the entries once, however often the table is read", () => {
    const entries: Record<string, number> = {};
    for (let i = 0; i < 80; i++) entries[`item${i}`] = i + 1;
    const big = table("bigprice", entries);
    const tableIr = JSON.stringify(
      toIr(
        script(
          big,
          command("buy", null, [
            set(variable("n"), big.get(variable("want"))),
            set(variable("m"), big.get(variable("want"), 0)),
            broadcast(fmt(big.get("item42"))),
          ]),
        ),
      ),
    );
    const whenFn = defineFn(
      "bigprice",
      [param("id", "text")],
      "number",
      Object.entries(entries).map(([id, n]) =>
        ifElse(equals(localVar("id"), id), [returnValue(n)]),
      ),
    );
    const whenIr = JSON.stringify(
      toIr(
        script(
          whenFn.definition,
          command("buy", null, [
            set(variable("n"), whenFn(variable("want"))),
            set(variable("m"), whenFn(variable("want"))),
            broadcast(fmt(whenFn("item42"))),
          ]),
        ),
      ),
    );
    expect(tableIr.split("item42").length - 1).toBe(2);
    expect(Buffer.byteLength(tableIr)).toBeLessThan(Buffer.byteLength(whenIr) / 5);
  });
});
