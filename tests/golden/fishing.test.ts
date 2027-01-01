import { describe, expect, it } from "vitest";
import { fishingprioScript } from "../../examples/fishingprio.js";
import {
  emit,
  fishingApproachAngle,
  fishingBiteTime,
  fishingWaitTime,
  localVar,
  num,
  onFishCast,
  onJoin,
  script,
  set,
  setFishingApproachAngle,
  setFishingBiteTime,
  setFishingWaitTime,
  timespan,
  variable,
  waitFor,
} from "../../src/index.js";

describe("fishing priority slots (issue #224)", () => {
  it("the fishingprio sample", () => {
    expect(emit(fishingprioScript)).toBe(
      "on fishing state change with priority normal:\n" +
        '    if name of player is "FishPrioBot":\n' +
        '        broadcast "[fishprio] state-normal %event-fishing state%"\n' +
        "\n" +
        "on fishing line cast with priority low:\n" +
        '    if name of player is "FishPrioBot":\n' +
        '        broadcast "[fishprio] cast-low"\n' +
        "        cancel event\n" +
        "\n" +
        "on fishing state change with priority low:\n" +
        '    if name of player is "FishPrioBot":\n' +
        '        broadcast "[fishprio] state-low %event-fishing state%"\n',
    );
  });
});

describe("timespans (phase 23)", () => {
  it("waitFor, the fishing expressions and their setters", () => {
    expect(
      emit(
        script(
          onJoin([set(localVar("t"), timespan(2, "seconds")), waitFor(localVar("t"))]),
          onFishCast([
            setFishingWaitTime("min", timespan(5, "seconds")),
            setFishingWaitTime("max", localVar("t")),
            setFishingBiteTime(localVar("t")),
            setFishingApproachAngle("max", num(90)),
            set(variable("x"), fishingWaitTime("max")),
            set(variable("y"), fishingBiteTime()),
            set(variable("z"), fishingApproachAngle("min")),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {_t} to 2 seconds\n" +
        "    wait {_t}\n" +
        "\n" +
        "on fishing line cast:\n" +
        "    set min fishing wait time to 5 seconds\n" +
        "    set max fishing wait time to {_t}\n" +
        "    set fishing bite time to {_t}\n" +
        "    set max fishing approach angle to 90\n" +
        "    set {x} to max fishing wait time\n" +
        "    set {y} to fishing bite time\n" +
        "    set {z} to min fishing approach angle\n",
    );
  });
});
