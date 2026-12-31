import { describe, expect, it } from "vitest";
import {
  animateDisplay,
  displaysTagged,
  dismountDisplay,
  emit,
  ifElse,
  chunkLoaded,
  type DisplayChanges,
  isEngineOnlyScript,
  item,
  lastSpawnedEntity,
  localVar,
  location,
  not,
  num,
  onJoin,
  player,
  removeDisplay,
  script,
  send,
  setDisplay,
  spawnBlockDisplay,
  spawnItemDisplay,
  spawnTextDisplay,
  type Stmt,
  str,
  timespan,
} from "../../src/index.js";
import { displaysScript } from "../../examples/displays.js";
import { fixture } from "./fixture.js";

const HERE = location(0, 64, 0);
const lines = (...body: Stmt[]): string[] =>
  emit(script(onJoin(body)))
    .trimEnd()
    .split("\n")
    .slice(1)
    .map((line) => line.replace(/^ {4}/, ""));
const changed = (changes: DisplayChanges): string[] =>
  lines(setDisplay(localVar("d"), changes)).slice(1);

describe("whole sample programs (golden fixtures)", () => {
  it("displays", () => {
    expect(emit(displaysScript)).toBe(fixture("displays.sk"));
    expect(isEngineOnlyScript(displaysScript)).toBe(false);
  });
});

describe("display entities", () => {
  it("spawns without options and writes only what was given", () => {
    expect(
      lines(
        spawnTextDisplay(HERE, "a\nb"),
        spawnBlockDisplay(HERE, "stone"),
        spawnItemDisplay(HERE, item("apple")),
      ),
    ).toEqual([
      "spawn text display at location(0, 64, 0)",
      'set text of last spawned entity to "a%nl%b"',
      "spawn block display at location(0, 64, 0)",
      "set block data of last spawned entity to minecraft:stone",
      "spawn item display at location(0, 64, 0)",
      "set item of last spawned entity to apple",
    ]);
  });

  it("reads one display or a list, by what the target is", () => {
    const of = "{_skript-ts displays::*}";
    expect(lines(setDisplay(lastSpawnedEntity(), { scale: 1 }))[0]).toBe(
      `set ${of} to display within last spawned entity`,
    );
    expect(lines(setDisplay(displaysTagged("a"), { scale: 1 }))[0]).toBe(
      `set ${of} to displays within (all displays where [input has the scoreboard tag "a"])`,
    );
    expect(lines(removeDisplay(localVar("d")), dismountDisplay(localVar("d")))).toEqual([
      "delete display within {_d}",
      "make (display within {_d}) dismount",
    ]);
  });

  it("starts an animation before writing the end state", () => {
    const of = "{_skript-ts displays::*}";
    expect(
      lines(
        animateDisplay(localVar("d"), { scale: 2, over: timespan(1, "seconds"), delay: 3 }),
      ).slice(1),
    ).toEqual([
      `set interpolation delay of ${of} to 3 ticks`,
      `set interpolation duration of ${of} to 1 seconds`,
      `set display scale of ${of} to vector(2)`,
    ]);
  });

  it("writes block states, colors and axes in one form", () => {
    const of = "{_skript-ts displays::*}";
    expect(changed({ block: " Oak Log [ axis = x ] " })).toEqual([
      `set block data of ${of} to minecraft:oak_log[axis=x]`,
    ]);
    expect(changed({ background: "#ff000080" })).toEqual([
      `set color of ${of} to rgb(255, 0, 0, 128)`,
    ]);
    expect(changed({ background: "#FF0000" })).toEqual([
      `set color of ${of} to rgb(255, 0, 0, 255)`,
    ]);
    expect(changed({ glowing: true, glowColor: "#0a141E" })).toEqual([
      `set glowing of ${of} to true`,
      `set glow color override of ${of} to rgb(10, 20, 30)`,
    ]);
    expect(changed({ glowColor: "team" })).toEqual([`reset glow color override of ${of}`]);
    expect(changed({ rotation: { axis: [0, -3, 4], degrees: num(30) } })).toEqual([
      `set left rotation of ${of} to axisAngle(30, vector(0, -0.6, 0.8))`,
    ]);
  });

  it("negates the chunk condition", () => {
    const say = send(player(), str("x"));
    expect(lines(ifElse(not(chunkLoaded(HERE)), [say]))[0]).toBe(
      "if chunk at location(0, 64, 0) is not loaded:",
    );
  });

  it("rejects what no display can take", () => {
    const bad: DisplayChanges[] = [
      {},
      { billboard: "middle" as never },
      { align: "justify" as never },
      { itemTransform: "hand" as never },
      { scale: Number.NaN },
      { scale: [1, 2] as never },
      { translation: [0, Infinity, 0] },
      { rotation: { axis: [0, 0, 0], degrees: 1 } },
      { rotation: { axis: "w" as never, degrees: 1 } },
      { brightness: { block: 16, sky: 0 } },
      { opacity: 256 },
      { opacity: 0.5 },
      { viewRange: -1 },
      { teleportDuration: 60 },
      { background: "red" as never },
      { background: "#fff" },
      { glowColor: "#FF000080" },
      { glowColor: "red" as never },
      { block: "oak_stairs[facing]" },
      { block: "" },
      { tag: " " },
    ];
    for (const changes of bad) {
      expect(() => setDisplay(localVar("d"), changes), JSON.stringify(changes)).toThrow(RangeError);
    }
  });
});
