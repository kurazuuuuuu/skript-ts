import { describe, expect, it } from "vitest";
import {
  bossBar,
  clearTitle,
  emit,
  fmt,
  healthOf,
  isEngineOnlyScript,
  localVar,
  onJoin,
  player,
  resetTitle,
  script,
  sendActionBar,
  sendSubtitle,
  sendTitle,
  setBossBarColor,
  str,
  timespan,
  variable,
} from "../../src/index.js";
import { displayScript } from "../../examples/display.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("display", () => {
    expect(emit(displayScript)).toBe(fixture("display.sk"));
  });
});

describe("display effects and boss bars (phase 21)", () => {
  it("title sends: full, untimed, stay-only and fade forms", () => {
    expect(
      emit(
        script(
          onJoin([
            sendTitle(player(), str("Hello"), {
              subtitle: str("World"),
              fadeIn: { amount: 1, unit: "seconds" },
              stay: { amount: 5, unit: "seconds" },
              fadeOut: { amount: 1, unit: "seconds" },
            }),
            sendTitle(player(), str("Plain")),
            sendTitle(player(), str("Stay"), { stay: { amount: 5, unit: "seconds" } }),
            sendTitle(player(), str("Fades"), {
              fadeIn: { amount: 10, unit: "ticks" },
              fadeOut: { amount: 2, unit: "seconds" },
            }),
            sendTitle(player(), str("Out"), { fadeOut: { amount: 2, unit: "seconds" } }),
            sendTitle(player(), str("Long"), { stay: { amount: 2, unit: "minutes" } }),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    send title "Hello" with subtitle "World" to player for 5 seconds with fadein 1 seconds and fade out 1 seconds\n' +
        '    send title "Plain" to player\n' +
        '    send title "Stay" to player for 5 seconds\n' +
        '    send title "Fades" to player with fadein 10 ticks and fade out 2 seconds\n' +
        '    send title "Out" to player with fade out 2 seconds\n' +
        '    send title "Long" to player for 2 minutes\n',
    );
  });
  it("subtitle-only sends, action bar, clear and reset", () => {
    expect(
      emit(
        script(
          onJoin([
            sendSubtitle(player(), str("Sub")),
            sendSubtitle(player(), str("Timed Sub"), { stay: { amount: 5, unit: "seconds" } }),
            sendActionBar(player(), str("Bar")),
            sendActionBar(player(), fmt("hp=", healthOf(player()))),
            clearTitle(player()),
            resetTitle(player()),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    send subtitle "Sub" to player\n' +
        '    send subtitle "Timed Sub" to player for 5 seconds\n' +
        '    send action bar "Bar" to player\n' +
        '    send action bar "hp=%health of player%" to player\n' +
        "    clear title of player\n" +
        "    reset title of player\n",
    );
  });
  it("title texts are any expression", () => {
    expect(
      emit(
        script(
          onJoin([sendTitle(player(), localVar("t")), sendTitle(player(), fmt("Hi ", player()))]),
        ),
      ),
    ).toBe(
      "on join:\n" + "    send title {_t} to player\n" + '    send title "Hi %player%" to player\n',
    );
  });
  it("api guards: title timings and boss bar colors", () => {
    expect(() => sendTitle(player(), str("x"), { stay: { amount: -1, unit: "seconds" } })).toThrow(
      RangeError,
    );
    expect(() =>
      sendTitle(player(), str("x"), { fadeIn: { amount: Number.NaN, unit: "seconds" } }),
    ).toThrow(RangeError);
    expect(() =>
      sendTitle(player(), str("x"), { fadeOut: { amount: 1, unit: "fortnights" as never } }),
    ).toThrow(RangeError);
    expect(() => sendSubtitle(player(), str("x"), { stay: { amount: -2, unit: "ticks" } })).toThrow(
      RangeError,
    );
    expect(() => bossBar({ color: "orange" as never })).toThrow(RangeError);
    expect(() => setBossBarColor(variable("bar"), "black" as never)).toThrow(RangeError);
    // Zero-length timings are valid (an instant fade).
    expect(
      emit(
        script(onJoin([sendTitle(player(), str("x"), { fadeIn: { amount: 0, unit: "ticks" } })])),
      ),
    ).toBe('on join:\n    send title "x" to player with fadein 0 ticks\n');
  });
  it("the display sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(displayScript)).toBe(false);
  });
});

describe("timespans (phase 23)", () => {
  it("title timings accept expressions and the extended literal units", () => {
    expect(
      emit(
        script(
          onJoin([
            sendTitle(player(), str("x"), {
              fadeIn: timespan(1, "seconds"),
              stay: { amount: 2, unit: "hours" },
            }),
          ]),
        ),
      ),
    ).toBe('on join:\n    send title "x" to player for 2 hours with fadein 1 seconds\n');
  });
});
