import { describe, expect, it } from "vitest";
import {
  blockAt,
  broadcast,
  clockTime,
  emit,
  equals,
  every,
  eventBlock,
  eventPlayer,
  fmt,
  gameRuleOf,
  ifElse,
  isEngineOnlyScript,
  item,
  location,
  localVar,
  locationOf,
  num,
  onJoin,
  offsetLocation,
  player,
  relativeBlock,
  script,
  set,
  setBlockAt,
  setGameRule,
  setWorldTime,
  setWorldWeather,
  str,
  teleport,
  weatherType,
  world,
  worldOf,
  worldTime,
  worldWeather,
  xOf,
  yOf,
  zOf,
} from "../../src/index.js";
import { spawnScript } from "../../examples/spawn.js";
import { worldScript } from "../../examples/world.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("spawn", () => {
    expect(emit(spawnScript)).toBe(fixture("spawn.sk"));
  });
  it("world", () => {
    expect(emit(worldScript)).toBe(fixture("world.sk"));
  });
});

describe("game rules (engine-only)", () => {
  it("builds the read and the write by command name, world optional", () => {
    expect(gameRuleOf("advance_time")).toMatchObject({ kind: "gameRuleOf", name: "advance_time" });
    expect(gameRuleOf("advance_time", world("world"))).toMatchObject({
      kind: "gameRuleOf",
      name: "advance_time",
      world: { kind: "world", name: "world" },
    });
    expect(setGameRule("maxEntityCramming", 7)).toMatchObject({
      kind: "setGameRule",
      name: "maxEntityCramming",
      value: { kind: "number", value: 7 },
    });
    expect(setGameRule("advance_time", false, world("world"))).toMatchObject({
      kind: "setGameRule",
      value: { kind: "boolean", value: false },
      world: { kind: "world", name: "world" },
    });
  });

  it("the .sk emitter refuses both, and the script is engine-only", () => {
    const read = script(onJoin([set(localVar("v"), gameRuleOf("advance_time"))]));
    const write = script(onJoin([setGameRule("advance_time", false)]));
    expect(isEngineOnlyScript(read)).toBe(true);
    expect(isEngineOnlyScript(write)).toBe(true);
    expect(() => emit(read)).toThrow(/engine-only/);
    expect(() => emit(write)).toThrow(/engine-only/);
  });
});

describe("effects", () => {
  it("teleport to a location expression", () => {
    expect(emit(script(onJoin([teleport(player(), locationOf(eventPlayer()))])))).toBe(
      "on join:\n    teleport player to location of event-player\n",
    );
  });
});

describe("world operations and periodical events (phase 18)", () => {
  it("block, location, coordinate and offset expressions in value position", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("b"), blockAt(localVar("l"))),
            set(localVar("l2"), location(num(10), num(64), num(-5))),
            set(localVar("l3"), location(num(10), num(64), num(-5), world("world"))),
            set(localVar("x"), xOf(localVar("l"))),
            set(localVar("y"), yOf(localVar("l"))),
            set(localVar("z"), zOf(localVar("l"))),
            set(localVar("o"), offsetLocation(localVar("l"), num(2), num(0), num(-1))),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {_b} to block at {_l}\n" +
        "    set {_l2} to location(10, 64, -5)\n" +
        '    set {_l3} to location(10, 64, -5, world "world")\n' +
        "    set {_x} to x-coordinate of {_l}\n" +
        "    set {_y} to y-coordinate of {_l}\n" +
        "    set {_z} to z-coordinate of {_l}\n" +
        "    set {_o} to {_l} ~ vector(2, 0, -1)\n",
    );
  });
  it("a location with a facing: world first, then yaw and pitch", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("a"), location(10, 64, -5, { yaw: 270, pitch: 45 })),
            set(localVar("b"), location(10, 64, -5, { world: world("mine"), yaw: 90 })),
            set(localVar("c"), location(10, 64, -5, { world: world("mine"), pitch: -30 })),
            set(localVar("d"), location(10, 64, -5, { world: world("mine") })),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {_a} to location(10, 64, -5, world of location(0, 0, 0), 270, 45)\n" +
        '    set {_b} to location(10, 64, -5, world "mine", 90)\n' +
        '    set {_c} to location(10, 64, -5, world "mine", 0, -30)\n' +
        '    set {_d} to location(10, 64, -5, world "mine")\n',
    );
  });
  it("relative blocks: every direction phrase, with and without a count", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("a"), relativeBlock(eventBlock(), "above")),
            set(localVar("b"), relativeBlock(eventBlock(), "below", 2)),
            set(localVar("c"), relativeBlock(eventBlock(), "north")),
            set(localVar("d"), relativeBlock(eventBlock(), "south", 3)),
            set(localVar("e"), relativeBlock(eventBlock(), "east")),
            set(localVar("f"), relativeBlock(eventBlock(), "west")),
            set(localVar("g"), relativeBlock(eventBlock(), "front")),
            set(localVar("h"), relativeBlock(eventBlock(), "behind", 2)),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        "    set {_a} to block above event-block\n" +
        "    set {_b} to block 2 below event-block\n" +
        "    set {_c} to block north of event-block\n" +
        "    set {_d} to block 3 south of event-block\n" +
        "    set {_e} to block east of event-block\n" +
        "    set {_f} to block west of event-block\n" +
        "    set {_g} to block in front of event-block\n" +
        "    set {_h} to block 2 behind event-block\n",
    );
  });
  it("world, time and weather expressions and statements", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localVar("w"), world("world")),
            set(localVar("w2"), worldOf(player())),
            set(localVar("t"), worldTime(localVar("w"))),
            set(localVar("x"), worldWeather(localVar("w"))),
            ifElse(equals(localVar("x"), weatherType("rain")), [broadcast(str("wet"))]),
            ifElse(equals(localVar("t"), clockTime("13:00")), [broadcast(str("one"))]),
            setWorldTime(localVar("w"), clockTime("6:00")),
            setWorldTime(localVar("w"), localVar("t")),
            setWorldWeather(localVar("w"), "thunder"),
            setBlockAt(localVar("l"), item("gold block")),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {_w} to world "world"\n' +
        "    set {_w2} to world of player\n" +
        "    set {_t} to time in {_w}\n" +
        "    set {_x} to weather in {_w}\n" +
        "    if {_x} is rain:\n" +
        '        broadcast "wet"\n' +
        "    if {_t} is 13:00:\n" +
        '        broadcast "one"\n' +
        "    set time in {_w} to 6:00\n" +
        "    set time in {_w} to {_t}\n" +
        "    set weather in {_w} to thunder\n" +
        "    set block at {_l} to gold block\n",
    );
  });
  it("api guards: period, clock, weather and direction validation", () => {
    expect(() => every(0, "seconds", [])).toThrow(RangeError);
    expect(() => every(-1, "seconds", [])).toThrow(RangeError);
    expect(() => every(1, "hours" as never, [])).toThrow(RangeError);
    expect(() => clockTime("25:00")).toThrow(RangeError);
    expect(() => clockTime("9:60")).toThrow(RangeError);
    expect(() => clockTime("nine")).toThrow(RangeError);
    expect(() => weatherType("snow" as never)).toThrow(RangeError);
    expect(() => setWorldWeather(world("world"), "snow" as never)).toThrow(RangeError);
    expect(() => world("")).toThrow(RangeError);
    expect(() => relativeBlock(eventBlock(), "up" as never)).toThrow(RangeError);
    expect(() => relativeBlock(eventBlock(), "above", 0)).toThrow(RangeError);
    // clockTime canonicalizes: a padded hour reads back unpadded.
    expect(emit(script(onJoin([setWorldTime(world("world"), clockTime("06:05"))])))).toBe(
      'on join:\n    set time in world "world" to 6:05\n',
    );
  });
  it("the world sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(worldScript)).toBe(false);
    expect(
      isEngineOnlyScript(
        script(
          every(5, "seconds", [broadcast(fmt("t=", worldTime(world("world"))))]),
          onJoin([setBlockAt(location(num(1), num(2), num(3)), item("stone"))]),
        ),
      ),
    ).toBe(false);
  });
});
