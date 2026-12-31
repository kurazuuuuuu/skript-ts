import { describe, expect, it } from "vitest";
import {
  argument,
  broadcast,
  call,
  deleteVar,
  emit,
  fmt,
  isEngineOnlyScript,
  listAdd,
  listRemove,
  listSize,
  listVar,
  localList,
  loopIndex,
  loopList,
  loopValue,
  num,
  onJoin,
  player,
  script,
  send,
  set,
  sortedList,
  splitText,
  str,
  variable,
} from "../../src/index.js";
import { listsScript } from "../../examples/lists.js";
import { sortedScript } from "../../examples/sorted.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("lists", () => {
    expect(emit(listsScript)).toBe(fixture("lists.sk"));
  });
  it("sorted", () => {
    expect(emit(sortedScript)).toBe(fixture("sorted.sk"));
  });
});

describe("sortedList expression (feedback C5)", () => {
  it("the sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(sortedScript)).toBe(false);
  });
  it("emits `sorted <list>` for every list-valued operand shape", () => {
    expect(emit(script(onJoin([set(listVar("s"), sortedList(listVar("l")))])))).toBe(
      "on join:\n    set {s::*} to sorted {l::*}\n",
    );
    expect(emit(script(onJoin([set(localList("s"), sortedList(localList("l")))])))).toBe(
      "on join:\n    set {_s::*} to sorted {_l::*}\n",
    );
    expect(
      emit(script(onJoin([set(localList("s"), sortedList(splitText(str("b,a"), str(","))))]))),
    ).toBe('on join:\n    set {_s::*} to sorted split "b,a" at ","\n');
    expect(emit(script(onJoin([set(localList("s"), sortedList(call("shuffled")))])))).toBe(
      "on join:\n    set {_s::*} to sorted shuffled()\n",
    );
  });
  it("emits %-wrapped inside a string", () => {
    expect(emit(script(onJoin([broadcast(fmt("s=", sortedList(listVar("l"))))])))).toBe(
      'on join:\n    broadcast "s=%sorted {l::*}%"\n',
    );
  });
});

describe("list variables (phase 12)", () => {
  it("add / remove / delete statements", () => {
    expect(emit(script(onJoin([listAdd(listVar("groceries"), str("milk"))])))).toBe(
      'on join:\n    add "milk" to {groceries::*}\n',
    );
    expect(emit(script(onJoin([listRemove(listVar("groceries"), argument(1))])))).toBe(
      "on join:\n    remove arg-1 from {groceries::*}\n",
    );
    expect(emit(script(onJoin([deleteVar(variable("groceries", num(2)))])))).toBe(
      "on join:\n    delete {groceries::%2%}\n",
    );
    expect(emit(script(onJoin([deleteVar(listVar("groceries"))])))).toBe(
      "on join:\n    delete {groceries::*}\n",
    );
    expect(emit(script(onJoin([deleteVar(variable("plain"))])))).toBe(
      "on join:\n    delete {plain}\n",
    );
  });
  it("size and whole-list expressions in value and string positions", () => {
    expect(emit(script(onJoin([set(variable("n"), listSize(listVar("groceries")))])))).toBe(
      "on join:\n    set {n} to size of {groceries::*}\n",
    );
    expect(
      emit(
        script(
          onJoin([
            broadcast(fmt("n=", listSize(listVar("groceries")), " all=", listVar("groceries"))),
          ]),
        ),
      ),
    ).toBe('on join:\n    broadcast "n=%size of {groceries::*}% all=%{groceries::*}%"\n');
  });
  it("list loop exposes loop-index and loop-value", () => {
    expect(
      emit(
        script(
          onJoin([
            loopList(listVar("groceries"), [
              send(player(), fmt("item ", loopIndex(), ": ", loopValue())),
            ]),
          ]),
        ),
      ),
    ).toBe(
      'on join:\n    loop {groceries::*}:\n        send "item %loop-index%: %loop-value%" to player\n',
    );
  });
});

describe("api guards", () => {
  it("listVar rejects an empty name", () => {
    expect(() => listVar("")).toThrow(RangeError);
    expect(() => listVar("  ")).toThrow(RangeError);
  });
});
