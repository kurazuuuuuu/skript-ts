import { describe, expect, it } from "vitest";
import {
  dateFromUnix,
  differenceBetween,
  emit,
  fishingApproachAngle,
  fishingWaitTime,
  isEngineOnlyScript,
  localVar,
  now,
  num,
  onJoin,
  param,
  remove,
  script,
  set,
  setFishingApproachAngle,
  setFishingWaitTime,
  timespan,
  unixTimestamp,
  variable,
} from "../../src/index.js";
import { timespanScript } from "../../examples/timespan.js";
import { timeScript } from "../../examples/time.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("timespan", () => {
    expect(emit(timespanScript)).toBe(fixture("timespan.sk"));
  });
  it("time", () => {
    expect(emit(timeScript)).toBe(fixture("time.sk"));
  });
});

describe("timespans (phase 23)", () => {
  it("timespan literals of every unit in value position", () => {
    expect(
      emit(
        script(
          onJoin([
            set(variable("a"), timespan(5, "ticks")),
            set(variable("b"), timespan(2.5, "seconds")),
            set(variable("c"), timespan(3, "minutes")),
            set(variable("d"), timespan(1, "hours")),
            set(variable("e"), timespan(2, "days")),
            set(variable("f"), timespan(1, "weeks")),
            set(variable("g"), timespan(2, "months")),
            set(variable("h"), timespan(1, "years")),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {a} to 5 ticks\n" +
        "    set {b} to 2.5 seconds\n" +
        "    set {c} to 3 minutes\n" +
        "    set {d} to 1 hours\n" +
        "    set {e} to 2 days\n" +
        "    set {f} to 1 weeks\n" +
        "    set {g} to 2 months\n" +
        "    set {h} to 1 years\n",
    );
  });
  it("the remove statement on a variable", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("t"), timespan(5, "seconds")),
            remove(localVar("t"), timespan(1, "seconds")),
          ]),
        ),
      ),
    ).toBe("on join:\n    set {_t} to 5 seconds\n    remove 1 seconds from {_t}\n");
  });
  it("api guards: timespan literals and fishing bounds", () => {
    expect(() => timespan(-1, "seconds")).toThrow(RangeError);
    expect(() => timespan(Number.NaN, "seconds")).toThrow(RangeError);
    expect(() => timespan(1, "fortnights" as never)).toThrow(RangeError);
    expect(() => fishingWaitTime("middle" as never)).toThrow(RangeError);
    expect(() => fishingApproachAngle("middle" as never)).toThrow(RangeError);
    expect(() => setFishingWaitTime("middle" as never, timespan(1, "seconds"))).toThrow(RangeError);
    expect(() => setFishingApproachAngle("middle" as never, num(1))).toThrow(RangeError);
    expect(() => param("t", "timespan")).not.toThrow();
    expect(() => param("ts", "timespans")).not.toThrow();
  });
  it("the timespan sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(timespanScript)).toBe(false);
  });
  it("date expressions emit the probed forms (feedback C3)", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("x"), now()),
            set(localVar("u"), unixTimestamp(localVar("x"))),
            set(localVar("d"), dateFromUnix(localVar("u"))),
            set(localVar("g"), differenceBetween(localVar("d"), localVar("x"))),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n    set {_x} to now\n    set {_u} to unix timestamp of {_x}\n    set {_d} to unix date of {_u}\n    set {_g} to difference between {_d} and {_x}\n",
    );
  });
  it("api guards: date function parameter types (feedback C3)", () => {
    expect(() => param("d", "date")).not.toThrow();
    expect(() => param("ds", "dates")).not.toThrow();
  });
  it("the time sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(timeScript)).toBe(false);
  });
});
