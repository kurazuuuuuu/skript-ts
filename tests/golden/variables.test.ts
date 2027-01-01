import { describe, expect, it } from "vitest";
import {
  add,
  bool,
  broadcast,
  call,
  emit,
  fmt,
  ifElse,
  isEngineOnlyScript,
  isSet,
  item,
  localHandle,
  listVar,
  localVar,
  memoryList,
  memoryVar,
  not,
  num,
  onJoin,
  player,
  playerVar,
  script,
  send,
  set,
  str,
  variable,
  whileLoop,
} from "../../src/index.js";
import { uuidvarsScript } from "../../examples/uuidvars.js";
import { uuidofScript } from "../../examples/uuidof.js";
import { varhandlesScript } from "../../examples/varhandles.js";
import { varindexScript } from "../../examples/varindex.js";
import { issetScript } from "../../examples/isset.js";
import { memoryvarScript } from "../../examples/memoryvar.js";
import { varrestartScript } from "../../examples/varrestart.js";
import { staleScript } from "../../examples/stale.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("uuidvars", () => {
    expect(emit(uuidvarsScript)).toBe(fixture("uuidvars.sk"));
  });
  it("uuidof", () => {
    expect(emit(uuidofScript)).toBe(fixture("uuidof.sk"));
  });
  it("varhandles", () => {
    expect(emit(varhandlesScript)).toBe(fixture("varhandles.sk"));
  });
  it("varindex", () => {
    expect(emit(varindexScript)).toBe(fixture("varindex.sk"));
  });
  it("isset", () => {
    expect(emit(issetScript)).toBe(fixture("isset.sk"));
  });
  it("memoryvar", () => {
    expect(emit(memoryvarScript)).toBe(fixture("memoryvar.sk"));
  });
  it("varrestart", () => {
    expect(emit(varrestartScript)).toBe(fixture("varrestart.sk"));
  });
  it("stale", () => {
    expect(emit(staleScript)).toBe(fixture("stale.sk"));
  });
});

describe("typed variable handles (feedback E6 / E7)", () => {
  it("playerVar builds the same nodes as variable(name, player)", () => {
    const balance = playerVar("balance");
    expect(balance.of(player())).toEqual(variable("balance", player()));
    expect(
      emit(
        script(
          onJoin([
            balance.set(player(), 100),
            balance.add(player(), num(5)),
            balance.remove(player(), "3"),
            balance.delete(player()),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {balance::%player%} to 100\n" +
        "    add 5 to {balance::%player%}\n" +
        '    remove "3" from {balance::%player%}\n' +
        "    delete {balance::%player%}\n",
    );
  });
  it("playerVar normalizes string / number / boolean literals and passes Expr through", () => {
    const flag = playerVar("flag");
    expect(
      emit(
        script(
          onJoin([
            flag.set(player(), true),
            flag.set(player(), "on"),
            flag.set(player(), variable("other", player())),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {flag::%player%} to true\n" +
        '    set {flag::%player%} to "on"\n' +
        "    set {flag::%player%} to {other::%player%}\n",
    );
  });
  it("localHandle builds the same nodes as localVar(name)", () => {
    const total = localHandle("total");
    expect(total.get()).toEqual(localVar("total"));
    expect(
      emit(
        script(
          onJoin([
            total.set(1),
            total.add(2),
            total.remove(num(1)),
            total.delete(),
            send(player(), fmt("total=", total.get())),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {_total} to 1\n" +
        "    add 2 to {_total}\n" +
        "    remove 1 from {_total}\n" +
        "    delete {_total}\n" +
        '    send "total=%{_total}%" to player\n',
    );
  });
  it("handles reject empty names at construction", () => {
    expect(() => playerVar("")).toThrow(RangeError);
    expect(() => playerVar("  ")).toThrow(RangeError);
    expect(() => localHandle("")).toThrow(RangeError);
    expect(() => localHandle("  ")).toThrow(RangeError);
  });
});

describe("multi-level variable indices (ext-varindex)", () => {
  it("legacy shapes stay byte-identical: no index and single index keep the old AST/IR", () => {
    expect(variable("x")).toEqual({ kind: "variable", name: "x" });
    expect(variable("x", player())).toEqual({ kind: "variable", name: "x", index: player() });
    expect(localVar("x")).toEqual({ kind: "localVariable", name: "x" });
    expect(localVar("x", num(1))).toEqual({ kind: "localVariable", name: "x", index: num(1) });
  });
  it("variable(name, a, b) emits {name::%a%::%b%} and carries indices only in the multi case", () => {
    expect(variable("xp", player(), str("mining"))).toEqual({
      kind: "variable",
      name: "xp",
      indices: [player(), str("mining")],
    });
    expect(emit(script(onJoin([set(variable("xp", player(), str("mining")), num(3))])))).toBe(
      'on join:\n    set {xp::%player%::%"mining"%} to 3\n',
    );
    expect(emit(script(onJoin([set(localVar("xp", str("a"), num(2)), num(1))])))).toBe(
      'on join:\n    set {_xp::%"a"%::%2%} to 1\n',
    );
  });
  it("playerVar with extra indices builds the same nodes as variable(name, player, ...)", () => {
    const xp = playerVar("xp");
    expect(xp.of(player(), str("mining"))).toEqual(variable("xp", player(), str("mining")));
    expect(
      emit(
        script(
          onJoin([
            xp.set(player(), str("mining"), 100),
            xp.add(player(), str("mining"), num(5)),
            xp.delete(player(), str("mining")),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {xp::%player%::%"mining"%} to 100\n' +
        '    add 5 to {xp::%player%::%"mining"%}\n' +
        '    delete {xp::%player%::%"mining"%}\n',
    );
  });
  it("localHandle with indices builds the same nodes as localVar(name, ...)", () => {
    const scratch = localHandle("scratch");
    expect(scratch.get(str("a"), str("b"))).toEqual(localVar("scratch", str("a"), str("b")));
    expect(
      emit(
        script(
          onJoin([
            scratch.set(str("a"), str("b"), 7),
            scratch.delete(str("a"), str("b")),
            set(localVar("out"), scratch.get(str("a"), str("b"))),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {_scratch::%"a"%::%"b"%} to 7\n' +
        '    delete {_scratch::%"a"%::%"b"%}\n' +
        '    set {_out} to {_scratch::%"a"%::%"b"%}\n',
    );
    // The same quoted indices inside a message interpolation
    // fail to load on Skript 2.17.1 (probed), so they refuse
    // at build time instead.
    expect(() =>
      emit(script(onJoin([send(player(), fmt("s=", scratch.get(str("a"), str("b"))))]))),
    ).toThrow(/cannot be embedded in a message/);
  });
});

describe("isSet condition (feedback T3 / C4)", () => {
  const y = [broadcast(str("y"))];
  const n = [broadcast(str("n"))];
  it("the sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(issetScript)).toBe(false);
  });
  it("emits `is set` for locals, globals and function-call results", () => {
    expect(emit(script(onJoin([ifElse(isSet(localVar("v")), y)])))).toBe(
      'on join:\n    if {_v} is set:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([ifElse(isSet(variable("v")), y)])))).toBe(
      'on join:\n    if {v} is set:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([ifElse(isSet(call("maybe", str("yes"))), y)])))).toBe(
      'on join:\n    if maybe("yes") is set:\n        broadcast "y"\n',
    );
  });
  it("not(isSet(...)) without an else uses the native `is not set` form", () => {
    expect(emit(script(onJoin([ifElse(not(isSet(localVar("v"))), y)])))).toBe(
      'on join:\n    if {_v} is not set:\n        broadcast "y"\n',
    );
  });
  it("not(isSet(...)) with an else swaps the branches", () => {
    expect(emit(script(onJoin([ifElse(not(isSet(variable("v"))), y, n)])))).toBe(
      'on join:\n    if {v} is set:\n        broadcast "n"\n    else:\n        broadcast "y"\n',
    );
  });
  it("heads a while loop, in positive and negated form", () => {
    expect(emit(script(onJoin([whileLoop(isSet(localVar("v")), y)])))).toBe(
      'on join:\n    while {_v} is set:\n        broadcast "y"\n',
    );
    expect(emit(script(onJoin([whileLoop(not(isSet(localVar("v"))), y)])))).toBe(
      'on join:\n    while {_v} is not set:\n        broadcast "y"\n',
    );
  });
});

describe("memory-only variables (feedback #7)", () => {
  it("memoryVar is variable() under a '-'-prefixed name, with indices", () => {
    expect(memoryVar("counter")).toEqual(variable("-counter"));
    expect(memoryVar("last_place", player())).toEqual(variable("-last_place", player()));
    expect(memoryVar("xp", player(), str("mining"))).toEqual(
      variable("-xp", player(), str("mining")),
    );
    expect(emit(script(onJoin([set(memoryVar("counter"), num(1))])))).toBe(
      "on join:\n    set {-counter} to 1\n",
    );
  });
  it("memoryList is listVar() under a '-'-prefixed name", () => {
    expect(memoryList("queue")).toEqual(listVar("-queue"));
    expect(emit(script(onJoin([send(player(), fmt(memoryList("queue")))])))).toBe(
      'on join:\n    send "%{-queue::*}%" to player\n',
    );
  });
  it("memoryVar/memoryList reject empty and already-prefixed names", () => {
    expect(() => memoryVar("")).toThrow(RangeError);
    expect(() => memoryVar("  ")).toThrow(RangeError);
    expect(() => memoryVar("-counter")).toThrow(RangeError);
    expect(() => memoryList("")).toThrow(RangeError);
    expect(() => memoryList("-queue")).toThrow(RangeError);
  });
  it("the sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(memoryvarScript)).toBe(false);
  });
});

describe("effects", () => {
  it("set variable to string / number / boolean / item", () => {
    expect(emit(script(onJoin([set(variable("a"), str("v"))])))).toBe(
      'on join:\n    set {a} to "v"\n',
    );
    expect(emit(script(onJoin([set(variable("a"), num(42))])))).toBe(
      "on join:\n    set {a} to 42\n",
    );
    expect(emit(script(onJoin([set(variable("a"), bool(false))])))).toBe(
      "on join:\n    set {a} to false\n",
    );
    expect(emit(script(onJoin([set(variable("a"), item("stone"))])))).toBe(
      "on join:\n    set {a} to stone\n",
    );
  });
  it("add to an indexed variable", () => {
    expect(emit(script(onJoin([add(variable("coins", player()), num(5))])))).toBe(
      "on join:\n    add 5 to {coins::%player%}\n",
    );
  });
});
