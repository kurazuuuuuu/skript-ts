import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as t from "../src/index.js";
import type { Cond, Expr, ExtArgs, Stmt } from "../src/index.js";
import { httpBody, httpStatus } from "../src/addons/http/index.js";
import { knownBlockNames } from "../src/preview/colors.js";
import {
  type EvaluateOptions,
  type Evaluation,
  entryLabels,
  evaluate,
} from "../src/preview/evaluate.js";
import { stateKey } from "../src/preview/voxels.js";
import { paintScript } from "../examples/paint.js";
import { worldScript } from "../examples/world.js";
import { digest, previewedLines } from "./preview-build.js";

type Top = Parameters<typeof t.script>[number];

const preview = (tops: readonly Top[], options?: EvaluateOptions): Evaluation =>
  evaluate([{ name: "test.ts", script: t.script(...tops) }], options);

/** Preview the body of one command. */
const run = (body: readonly Stmt[], options?: EvaluateOptions): Evaluation =>
  preview([t.command("go", null, body)], options);

/** Every block that is not air, as "x,y,z state", sorted. */
function blocks(result: Evaluation, world = "world"): string[] {
  const map = result.worlds.get(world);
  const out: string[] = [];
  for (const { cx, cy, cz, data } of map?.sections() ?? []) {
    data.forEach((id, i) => {
      const state = map?.palette.states[id];
      if (state === undefined || state.name === "air") return;
      const at = [cx * 16 + (i & 15), cy * 16 + (i >> 8), cz * 16 + ((i >> 4) & 15)];
      out.push(`${at.join(",")} ${stateKey(state)}`);
    });
  }
  return out.sort();
}

const at = t.location;
const stone = t.item("stone");
const place = (x: number, y: number, z: number, block = stone): Stmt =>
  t.setBlockAt(at(x, y, z), block);
const con = (text: string): Stmt => t.executeConsoleCommand(t.str(text));

describe("preview against a real server", () => {
  it("places exactly the blocks the engine placed, joined the same way", () => {
    const recorded: unknown = JSON.parse(
      readFileSync(join(import.meta.dirname, "fixtures", "preview-server.json"), "utf8"),
    );
    expect(digest(previewedLines())).toEqual(recorded);
  });
});

describe("preview of paint", () => {
  const paint = (shape: t.Expr, block = stone): string[] =>
    blocks(run([t.paint(shape, t.uniformFill(block))]));

  it("fills cuboids between any two corners", () => {
    expect(paint(t.cuboid(at(1, 65, 0), at(0, 64, 0)))).toEqual([
      "0,64,0 stone",
      "0,65,0 stone",
      "1,64,0 stone",
      "1,65,0 stone",
    ]);
  });

  it("follows the documented sphere and cylinder rules", () => {
    const inside = (dx: number, dy: number, dz: number, r: number): boolean =>
      dx * dx + dy * dy + dz * dz <= r * r;
    const ball: string[] = [];
    const tower: string[] = [];
    for (let x = -3; x <= 3; x++) {
      for (let y = -3; y <= 3; y++) {
        for (let z = -3; z <= 3; z++) {
          if (inside(x, y, z, 2.5)) ball.push(`${x},${70 + y},${z} stone`);
          if (y >= 0 && y < 3 && inside(x, 0, z, 2.5)) tower.push(`${x},${70 + y},${z} stone`);
        }
      }
    }
    expect(paint(t.sphere(at(0.9, 70.9, 0.9), 2.5))).toEqual(ball.sort());
    expect(paint(t.cylinder(at(0, 70, 0), 2.5, 3))).toEqual(tower.sort());
  });

  it("draws lines from end to end", () => {
    expect(paint(t.blockLine(at(0, 64, 0), at(3, 64, 1)))).toEqual([
      "0,64,0 stone",
      "1,64,0 stone",
      "2,64,1 stone",
      "3,64,1 stone",
    ]);
  });

  it("replaces only the named material, and later writes win", () => {
    const box = t.cuboid(at(0, 64, 0), at(2, 64, 0));
    const result = run([
      place(1, 64, 0),
      t.paint(box, t.uniformFill(t.item("gold block")), { replace: stone }),
      place(2, 64, 0),
      t.paint(box, t.uniformFill(t.item("dirt")), { replace: t.item("gold block") }),
    ]);
    expect(blocks(result)).toEqual(["1,64,0 dirt", "2,64,0 stone"]);
  });

  it("leaves other worlds apart", () => {
    const nether = t.location(0, 64, 0, t.world("world_nether"));
    const result = run([t.setBlockAt(nether, stone), place(1, 64, 0)]);
    expect(blocks(result)).toEqual(["1,64,0 stone"]);
    expect(blocks(result, "world_nether")).toEqual(["0,64,0 stone"]);
  });

  it("notes blocks outside the build height", () => {
    const result = run([t.paint(t.cuboid(at(0, 318, 0), at(0, 325, 0)), t.uniformFill(stone))]);
    expect(blocks(result)).toHaveLength(2);
    expect(result.notes).toMatchObject([{ what: "paint", count: 6 }]);
  });
});

describe("preview of fillBlocks", () => {
  const box = (item: string, physics?: boolean): Stmt =>
    t.fillBlocks(
      at(2, 65, 0),
      at(0, 64, 0),
      t.item(item),
      physics === undefined ? {} : { physics },
    );

  it("writes the box, and joins fences only with updates", () => {
    expect(blocks(run([box("stone")]))).toHaveLength(6);
    expect(blocks(run([box("oak fence", false)]))[0]).toBe("0,64,0 oak_fence");
    expect(blocks(run([box("stone"), box("air")]))).toEqual([]);
    const joined = run([t.fillBlocks(at(0, 64, 0), at(1, 64, 0), t.item("oak fence"))]);
    expect(blocks(joined)).toEqual(
      blocks(run([place(0, 64, 0, t.item("oak fence")), place(1, 64, 0, t.item("oak fence"))])),
    );
  });

  it("leaves a block that is the same already, and what is around it, alone", () => {
    const lone = blocks(run([box("oak fence", false)]));
    expect(blocks(run([box("oak fence", false), box("oak fence")]))).toEqual(lone);
    const joined = blocks(run([box("oak fence")]));
    const again = t.fillBlocks(at(0, 64, 0), at(0, 64, 0), t.item("oak fence"));
    expect(joined).not.toEqual(lone);
    expect(blocks(run([box("oak fence"), again]))).toEqual(joined);
    const wet = con("setblock 0 64 0 oak_fence[east=true,waterlogged=true] strict");
    expect(blocks(run([wet, t.wait(1, "ticks"), again]))).toEqual(["0,64,0 oak_fence[east=true]"]);
  });

  it("notes what is outside the build height and skips what is over the limit", () => {
    const deep = run([t.fillBlocks(at(0, -70, 0), at(0, -64, 0), stone)]);
    expect(blocks(deep)).toEqual(["0,-64,0 stone"]);
    expect(deep.notes).toMatchObject([{ what: "fillBlocks", count: 6 }]);
    const big = (physics: boolean): number =>
      run([t.fillBlocks(at(0, 0, 0), at(32, 31, 31), stone, { physics })]).skipped.length;
    expect([big(true), big(false)]).toEqual([1, 0]);
    expect(run([t.fillBlocks(at(3e9, 0, 0), at(3e9, 0, 0), stone)]).skipped).toHaveLength(1);
  });
});

describe("preview of console commands", () => {
  it("keeps block states and ignores commands that place nothing", () => {
    const result = run([
      con("/setblock 0 64 0 minecraft:oak_stairs[half=top, facing=east]"),
      con("say hello"),
      con("setblock 0 65 0 chest[facing=west]{Items:[{id:'a b',count:1}]} replace"),
    ]);
    expect(blocks(result)).toEqual([
      "0,64,0 oak_stairs[facing=east,half=top]",
      "0,65,0 chest[facing=west]",
    ]);
    expect(result.skipped).toEqual([]);
  });

  it("handles the modes of fill", () => {
    const filled = (...commands: string[]): string[] => blocks(run(commands.map(con)));
    expect(filled("fill 0 64 0 2 66 2 stone hollow")).toHaveLength(26);
    expect(filled("fill 0 64 0 2 66 2 dirt", "fill 0 64 0 2 66 2 air hollow")).toEqual([]);
    expect(filled("fill 0 64 0 2 66 2 dirt", "fill 0 64 0 2 66 2 air outline")).toEqual([
      "1,65,1 dirt",
    ]);
    expect(run([con("setblock 0 64 0 stone keep")]).notes).toHaveLength(1);
    expect(filled("setblock 0 64 0 dirt", "fill 0 64 0 1 64 0 stone keep")).toEqual([
      "0,64,0 dirt",
      "1,64,0 stone",
    ]);
    expect(
      filled(
        "setblock 0 64 0 oak_log[axis=x]",
        "setblock 1 64 0 oak_log",
        "fill 0 64 0 2 64 0 stone replace oak_log[axis=y]",
      ),
    ).toEqual(["0,64,0 oak_log[axis=x]", "1,64,0 stone"]);
  });

  it("joins very long rows", () => {
    const result = run([con("fill -9000 64 0 9000 64 0 oak_fence")]);
    expect(blocks(result)).toContain("0,64,0 oak_fence[east=true,west=true]");
  });

  it("reports what a server would refuse and what it cannot follow", () => {
    const why = (text: string): string | undefined => run([con(text)]).skipped[0]?.why;
    expect(why("fill 0 64 0 99 99 99 stone")).toContain("32768");
    expect(why("setblock 0 64 0 stoone")).toContain("not a block of Minecraft");
    expect(why("setblock ~ ~1 ~ stone")).toContain("relative");
    expect(why("setblock 0 400 0 stone")).toContain("outside the world");
    expect(why("fill 0 64 0 1 64 0 stone replace #logs")).toContain("#logs");
    expect(why("execute in the_nether run setblock 0 64 0 stone")).toContain('"execute"');
  });

  it("runs them after a command's own body, but at once elsewhere", () => {
    const both = [con("setblock 0 64 0 gold_block"), place(0, 64, 0)];
    expect(blocks(run(both))).toEqual(["0,64,0 gold_block"]);
    expect(blocks(run([t.wait(1, "seconds"), ...both]))).toEqual(["0,64,0 stone"]);
    expect(blocks(preview([t.every(1, "seconds", both)]))).toEqual(["0,64,0 stone"]);
  });
});

describe("preview of the logic around blocks", () => {
  it("runs onLoad first, wherever it stands", () => {
    const later = t.command("build", null, [place(0, 64, 0)]);
    const load = t.onLoad([con("setblock 0 64 0 gold_block")]);
    expect(blocks(preview([later, load]))).toEqual(["0,64,0 stone"]);
  });

  it("knows no command of its own in onLoad before a wait", () => {
    const build = t.command("build", null, [place(0, 64, 0)], { executableBy: "console" });
    const early = preview([build, t.onLoad([con("build"), place(1, 64, 0)])]);
    expect(early.skipped.map((s) => s.why)).toEqual([
      'Skript cannot run /build while the scripts load, only the engine can: put a wait(1, "ticks") before it',
    ]);
    const late = preview([build, t.onLoad([t.wait(1, "ticks"), con("build")])]);
    expect(late.skipped).toEqual([]);

    const tick = t.wait(1, "ticks");
    const told = (...body: Parameters<typeof t.onLoad>[0]): number =>
      preview([
        build,
        t.defineFunction("later", [], null, [tick, con("build")]),
        t.onLoad([...body, con("build")]),
      ]).skipped.filter((s) => s.why.includes("while the scripts load")).length;
    // The function has waited, its caller has not.
    expect(told(t.callStmt("later"))).toBe(1);
    const maybe = t.chance(0.5);
    expect(told(t.ifElse(maybe, [tick], [place(2, 64, 0)]))).toBe(1);
    expect(told(t.ifElse(maybe, [tick], [tick]))).toBe(0);
    expect(told(t.ifElse(maybe, [tick], [t.stopTrigger()]))).toBe(0);
  });

  it("follows loops, variables, arithmetic and text", () => {
    const result = run([
      t.loopTimes(2, [place(0, 0, 0)]),
      t.set(t.localVar("h"), t.num(3)),
      t.loopRange(1, t.localVar("h"), [t.setBlockAt(at(t.times(t.loopValue(), 2), 64, 0), stone)]),
      t.set(t.localList("names"), t.str("gold block")),
      t.listAdd(t.localList("names"), t.str("dirt")),
      t.set(t.localVar("x"), t.num(0)),
      t.loopList(t.localList("names"), [
        t.add(t.localVar("x"), t.num(1)),
        t.setBlockAt(at(t.localVar("x"), 70, 0), t.loopValue()),
      ]),
      t.whileLoop(t.lessThan(t.localVar("x"), t.num(5)), [
        t.add(t.localVar("x"), t.num(1)),
        t.executeConsoleCommand(t.fmt("setblock ", t.localVar("x"), " 80 0 stone")),
      ]),
    ]);
    expect(blocks(result)).toEqual([
      "0,0,0 stone",
      "1,70,0 gold_block",
      "2,64,0 stone",
      "2,70,0 dirt",
      "3,80,0 stone",
      "4,64,0 stone",
      "4,80,0 stone",
      "5,80,0 stone",
      "6,64,0 stone",
    ]);
    expect(result.skipped).toEqual([]);
  });

  it("follows functions and their return values", () => {
    const result = preview([
      t.defineFunction("up", [t.param("l", "location"), t.param("n", "number")], "location", [
        t.stopIf(t.greaterThan(t.localVar("n"), t.num(100))),
        t.returnValue(t.offsetLocation(t.localVar("l"), t.num(0), t.localVar("n"), t.num(0))),
      ]),
      t.command("go", null, [
        t.setBlockAt(t.call("up", at(0, 64, 0), t.num(3)), stone),
        t.setBlockAt(t.call("up", at(0, 64, 0), t.num(101)), stone),
      ]),
    ]);
    expect(blocks(result)).toEqual(["0,67,0 stone"]);
    expect(result.skipped).toHaveLength(1);
  });

  it("goes an odd distance from the exact place, or stays without one", () => {
    const from = t.location(0.5, 64, 0.5);
    const block = t.blockAt(t.location(5, 64, 0));
    const result = run([
      t.setBlockAt(t.locationOf(t.relativeBlock(from, "above", 2.5)), stone),
      t.setBlockAt(t.locationOf(t.relativeBlock(block, "above", 2.5)), stone),
      t.setBlockAt(t.offsetLocation(from, t.num(9), t.localVar("nothing"), t.num(0)), stone),
    ]);
    expect(blocks(result)).toEqual(["0,64,0 stone", "0,66,0 stone", "5,67,0 stone"]);
  });

  it("takes the decided branch, and shows both when only the server can decide", () => {
    const branch = (cond: t.Cond): Evaluation =>
      run([t.ifElse(cond, [place(0, 64, 0)], [place(1, 64, 0)])]);
    expect(blocks(branch(t.equals(t.str("A"), t.str("a"))))).toEqual(["0,64,0 stone"]);
    const open = branch(t.hasPermission(t.player(), "build"));
    expect(blocks(open)).toEqual(["0,64,0 stone", "1,64,0 stone"]);
    expect(open.notes[0]?.why).toContain("both branches are shown");
  });

  it("says so when it goes on past a guard it cannot decide", () => {
    const guard = t.stopIf(t.hasPermission(t.player(), "build"));
    const guarded = run([guard, place(0, 64, 0)]);
    expect(blocks(guarded)).toEqual(["0,64,0 stone"]);
    expect(guarded.notes[0]?.why).toContain("as if the script went on");
    expect(run([guard, t.send(t.player(), t.str("hi"))]).notes).toEqual([]);
    // An entry that only sets a variable matters as soon as the picture depends on it.
    const size = t.variable("size");
    const resize = t.command("resize", null, [guard, t.set(size, t.num(1))]);
    const build = t.command("build", null, [t.loopTimes(size, [place(0, 64, 0)])]);
    expect(preview([resize]).notes).toEqual([]);
    expect(preview([resize, build]).notes).toHaveLength(1);
  });

  it("follows the scripts' own commands where they are issued", () => {
    const layer = t.command(
      "layer",
      [t.cmdArg("integer")],
      [t.setBlockAt(at(0, t.argument(1), 0), stone), t.setBlockAt(t.locationOf(t.player()), stone)],
    );
    const build = t.command("build", null, [
      t.loopRange(64, 66, [t.executeConsoleCommand(t.fmt("layer ", t.loopValue()))]),
      con("layer"),
    ]);
    const result = preview([build, layer], { at: [9, 64, 9], run: ["/build"] });
    expect(blocks(result)).toEqual(["0,64,0 stone", "0,65,0 stone", "0,66,0 stone"]);
    expect(result.skipped.map(({ why }) => why)).toEqual([
      "the location has no value, so nothing is placed",
      "/layer is missing an argument, so it does not run",
    ]);
    const endless = preview([
      t.command("again", null, [con("again"), con("setblock 0 0 0 stone")]),
    ]);
    expect(endless.skipped[0]?.why).toContain("runs itself");
  });

  it("knows who can run what", () => {
    const own = t.command("own", null, [place(0, 64, 0)], { executableBy: "players" });
    const result = preview([t.command("go", null, [con("own")]), own], { run: ["/go"] });
    expect(result.skipped[0]?.why).toContain("for players only");
    const body = [t.setBlockAt(t.locationOf(t.player()), stone)];
    const periodical = preview([t.every(1, "seconds", body)], { at: [0, 64, 0] });
    expect(blocks(periodical)).toEqual([]);
    expect(periodical.skipped).toHaveLength(1);
  });

  it("remembers a cancelled event", () => {
    const result = preview([
      t.onJoin([
        t.cancelEvent(),
        t.ifElse(t.eventCancelled(), [place(0, 64, 0)], [place(1, 64, 0)]),
      ]),
    ]);
    expect(blocks(result)).toEqual(["0,64,0 stone"]);
  });

  it("compares blocks by type, and only those the script placed", () => {
    const check = (x: number): Stmt =>
      t.ifElse(t.equals(t.blockAt(at(x, 64, 0)), t.item("grass block")), [place(x, 65, 0)]);
    const known = run([
      place(0, 64, 0, t.item("grass block")),
      place(1, 64, 0),
      check(0),
      check(1),
    ]);
    expect(blocks(known)).toEqual(["0,64,0 grass_block", "0,65,0 stone", "1,64,0 stone"]);
    expect(known.notes).toEqual([]);
    expect(run([check(5)]).notes).toMatchObject([{ what: "condition" }]);
  });

  it("follows functions that call each other", () => {
    const a = t.defineFunction("a", [], null, [t.callStmt("b"), place(0, 64, 0)]);
    const b = t.defineFunction("b", [], null, [
      t.ifElse(t.isSet(t.variable("deep")), [t.callStmt("a")]),
    ]);
    const first = t.command("first", null, [t.callStmt("a")]);
    const second = t.command("second", null, [
      t.set(t.variable("deep"), t.num(1)),
      t.callStmt("b"),
    ]);
    expect(preview([a, b, first, second], { run: ["/second"] }).ran).toEqual(["/second"]);
    expect(blocks(preview([a, b, first, second], { run: ["/second"] }))).toHaveLength(1);
  });

  it("does not decide on a cancellation it cannot decide", () => {
    const unsure = t.ifElse(t.hasPermission(t.player(), "build"), [t.cancelEvent()]);
    const looped = t.loopTimes(t.variable("n"), [t.cancelEvent()]);
    for (const change of [unsure, looped]) {
      const check = t.ifElse(t.eventCancelled(), [place(0, 64, 0)]);
      expect(preview([t.onJoin([change, check])]).notes).toMatchObject([{ what: "condition" }]);
    }
  });

  it("says so when it goes on past a loop that may end the script", () => {
    const height = t.defineFunction("height", [], "number", [
      t.loopTimes(t.variable("n"), [t.returnValue(t.num(70))]),
      t.returnValue(t.num(64)),
    ]);
    const go = t.command("go", null, [t.setBlockAt(at(0, t.call("height"), 0), stone)]);
    expect(preview([height, go]).notes).toMatchObject([{ what: "loop" }]);
  });

  it("notes a wait inside a function, which lets the caller overtake it", () => {
    const later = t.defineFunction("later", [], null, [t.wait(1, "seconds"), place(0, 64, 0)]);
    const result = preview([later, t.command("go", null, [t.callStmt("later"), place(1, 64, 0)])]);
    expect(result.notes).toMatchObject([{ what: "wait" }]);
  });

  it("forgets what a left-out loop changes, also through functions", () => {
    const raise = t.defineFunction("raise", [], null, [t.add(t.variable("y"), t.num(1))]);
    const go = t.command("go", null, [
      t.set(t.variable("y"), t.num(64)),
      t.loopTimes(t.variable("n"), [t.callStmt("raise")]),
      t.setBlockAt(at(0, t.variable("y"), 0), stone),
    ]);
    const result = preview([raise, go]);
    expect(blocks(result)).toEqual([]);
    expect(result.skipped).toMatchObject([{ what: "setBlockAt" }]);
  });

  it("does not trust what an extension or an unfollowed call may have changed", () => {
    const n = t.variable("n");
    const row = t.loopTimes(n, [place(0, 64, 0)]);
    const changed = (...change: readonly Stmt[]): Evaluation =>
      preview([
        t.defineFunction("bump", [], "number", [t.set(n, t.num(9)), t.returnValue(t.num(1))]),
        t.command("bump", null, [t.set(n, t.num(9))]),
        t.command("go", null, [t.set(n, t.num(2)), ...change, t.wait(1, "ticks"), row]),
      ]);
    const unseen = httpStatus(); // any value only a server has
    const ext = (args: ExtArgs): Stmt => ({ kind: "extStmt", id: "kit:load", args });
    const value: Expr = { kind: "extExpr", id: "kit:read", args: { into: n } };
    const test: Cond = { kind: "extCond", id: "kit:test", args: { into: n } };
    for (const change of [
      ext({ into: n }),
      t.set(t.variable("other"), value),
      t.ifElse(test, []),
      t.send(t.player(), t.fmt("got ", value)),
      t.callStmt("elsewhere"),
      t.executeConsoleCommand(unseen),
      t.executeConsoleCommand(t.fmt("bump ", unseen)),
      con("elsewhere now"),
      con("execute as @a run bump"),
      t.executeConsoleCommand(t.fmt("execute as ", unseen, " run bump")),
      t.loopTimes(unseen, [ext({ into: n })]),
      t.loopTimes(unseen, [con("bump")]),
    ]) {
      const result = changed(change);
      expect(blocks(result), JSON.stringify(change)).toEqual([]);
      expect(result.skipped, JSON.stringify(change)).toContainEqual(
        expect.objectContaining({ what: "loopTimes" }),
      );
    }
    // A command held back until the body ends also undoes what the body sets after it.
    const late = changed(t.loopTimes(unseen, [con("bump")]), t.set(n, t.num(1)));
    expect(blocks(late)).toEqual([]);
    expect(blocks(changed(con("execute if entity @a run say hi")))).toHaveLength(1);
    // Untouched variables and lists the extension was not given stay known.
    expect(blocks(changed(ext({ into: t.variable("m"), from: t.str("n") })))).toHaveLength(1);
    // A function runs also where its result is not drawn.
    const nine = changed(t.send(t.player(), t.fmt(unseen, t.call("bump"))));
    expect(blocks(nine)).toHaveLength(1);
    expect(nine.skipped).toEqual([]);
  });

  it("reports calls it cannot follow, even where they are all an entry does", () => {
    const roof = t.command("roof", null, [t.callStmt("buildRoof")]);
    const ask = t.command("ask", null, [t.send(t.player(), t.fmt(t.call("buildWall")))]);
    const both = t.command("both", null, [con("roof"), con("reload")]);
    const only = (label: string): unknown =>
      preview([roof, ask, both], { run: [label] }).skipped.map(({ what, why }) => [what, why]);
    const missing = (name: string): string =>
      `no function "${name}" in the previewed files takes these arguments`;
    expect(only("/roof")).toEqual([["callStmt", missing("buildRoof")]]);
    expect(only("/ask")).toEqual([["function call", missing("buildWall")]]);
    expect(only("/both")).toEqual([
      ["executeConsoleCommand", 'console command "reload" is not evaluated'],
      ["callStmt", missing("buildRoof")],
    ]);
    expect(preview([ask]).skipped[0]?.loc?.file).toContain("preview.test.ts");
  });

  it("does not know where anyone stands once something may have moved them", () => {
    const warp = t.defineFunction("warp", [t.param("p", "player")], null, [
      t.teleport(t.localVar("p"), at(50, 70, 50)),
    ]);
    const below = t.setBlockAt(t.locationOf(t.player()), stone);
    const inWorldOf = t.setBlockAt(t.location(1, 64, 0, t.worldOf(t.player())), stone);
    const go = (...body: Stmt[]): Evaluation =>
      preview([warp, t.command("go", null, body), t.command("own", null, [con("tp @a 0 0 0")])], {
        at: [0, 64, 0],
        run: ["/go"],
      });
    const teleport = t.teleport(t.player(), at(50, 70, 50));
    const unseen = httpStatus();
    for (const move of [
      teleport,
      t.setVelocity(t.player(), t.num(0), t.num(1), t.num(0)),
      t.callStmt("warp", t.player()),
      t.callStmt("elsewhere"),
      { kind: "extStmt", id: "kit:launch", args: { who: t.player() } } as Stmt,
      t.loopTimes(unseen, [{ kind: "extStmt", id: "kit:launch", args: {} }]),
      t.ifElse(t.hasPermission(t.player(), "build"), [teleport]),
      t.loopTimes(unseen, [teleport]),
      con("tp @a 50 70 50"),
      con("minecraft:teleport @a 50 70 50"),
      con("execute as @a run tp @s 50 70 50"),
      con("spreadplayers 0 0 1 9 false @a"),
      con("own"),
      t.executeConsoleCommand(t.fmt("tp @a ", unseen, " 70 50")),
      t.executeConsoleCommand(t.fmt("execute as @a run ", unseen)),
      con("data merge entity @e[limit=1] {Pos:[50d,70d,50d]}"),
      con("data modify entity @e[limit=1] Pos[1] set value 70d"),
      con("data remove entity @e[limit=1] Motion"),
      con("execute as @e run data modify entity @s Pos[1] set value 70d"),
      con("execute store result entity @e[limit=1] Pos[1] double 1 run data get storage kit:a y"),
      t.executeConsoleCommand(t.fmt("data modify entity ", unseen, " Pos[1] set value 70d")),
      t.executeConsoleCommand(t.fmt("data modify ", unseen, " Pos[1] set value 70d")),
    ]) {
      const result = go(move, t.wait(1, "ticks"), below, inWorldOf);
      expect(blocks(result), JSON.stringify(move)).toEqual([]);
      expect(
        result.skipped.filter(({ what }) => what === "setBlockAt"),
        JSON.stringify(move),
      ).toHaveLength(2);
    }
    for (const still of [
      con("data get entity @e[limit=1] Pos"),
      con("data modify storage kit:a y set from entity @e[limit=1] Pos[1]"),
      con("data merge storage kit:a {y:1}"),
      con("data merge block 0 0 0 {}"),
      con("execute as @e run data modify storage kit:a y set value 1"),
      t.executeConsoleCommand(t.fmt("data modify storage kit:a y set value ", unseen)),
    ]) {
      const result = go(still, t.wait(1, "ticks"), below);
      expect(blocks(result), JSON.stringify(still)).toEqual(["0,64,0 stone"]);
    }
    // Before the move, or with a location read before it, the position is known.
    const spot = t.localVar("spot");
    const early = go(
      below,
      t.set(spot, t.locationOf(t.player())),
      teleport,
      t.setBlockAt(spot, stone),
    );
    expect(blocks(early)).toEqual(["0,64,0 stone"]);
    expect(early.skipped).toEqual([]);
    expect(blocks(go(con("tp @a 50 70 50"), below))).toEqual(["0,64,0 stone"]); // held back
    // Every entry starts with the player at --at.
    const next = preview([t.command("a", null, [teleport]), t.command("b", null, [below])], {
      at: [0, 64, 0],
    });
    expect(blocks(next)).toEqual(["0,64,0 stone"]);
  });

  it("does not work out results that nothing needs", () => {
    const m = t.localVar("m");
    const again = (): Expr => t.call("fib", t.fmt(m));
    const fib = t.defineFunction("fib", [t.param("m", "text")], "text", [
      t.ifElse(t.equals(m, httpBody()), [t.returnValue(m)]),
      t.returnValue(t.fmt(again(), again())),
    ]);
    const started = performance.now();
    const forever = t.defineFunction("forever", [], null, [
      t.whileLoop(t.equals(t.num(1), t.num(1)), [t.add(t.variable("rounds"), t.num(1))]),
    ]);
    const body = [t.send(t.player(), again()), t.callStmt("forever"), place(0, 64, 0)];
    const go = t.command("go", null, body);
    expect(blocks(preview([fib, forever, go]))).toHaveLength(1);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("does not take entries deep below a list it lost as unset", () => {
    const grid = (...path: Expr[]) => t.localVar("grid", ...path);
    const entry = grid(t.num(1), t.num(2));
    const write = t.set(grid(httpStatus(), t.num(2)), t.num(70));
    const fallback = t.ifElse(t.isSet(entry), [], [place(0, 64, 0)]);
    expect(run([fallback]).notes).toEqual([]);
    expect(run([write, fallback]).notes).toMatchObject([{ what: "condition" }]);
    expect(run([write, t.set(entry, t.num(65)), fallback]).notes).toEqual([]);
  });

  it("does not trust a variable that only some branches set", () => {
    const result = run([
      t.set(t.localVar("y"), t.num(64)),
      t.ifElse(t.hasPermission(t.player(), "build"), [t.set(t.localVar("y"), t.num(70))]),
      t.setBlockAt(at(0, t.localVar("y"), 0), stone),
    ]);
    expect(blocks(result)).toEqual([]);
    expect(result.skipped).toMatchObject([{ what: "setBlockAt" }]);
  });

  it("ends loops that would never end", () => {
    const result = run([t.whileLoop(t.equals(t.num(1), t.num(1)), [place(0, 64, 0)])]);
    expect(blocks(result)).toEqual(["0,64,0 stone"]);
    expect(result.skipped[0]?.why).toContain("cut off");
  });

  it("draws random values from a fixed seed and says so", () => {
    const scatter = (): Evaluation =>
      run([
        t.loopTimes(20, [
          t.setBlockAt(at(t.randomInteger(0, 50), 64, t.randomInteger(0, 50)), stone),
        ]),
      ]);
    const first = scatter();
    expect(blocks(first).length).toBeGreaterThan(10);
    expect(blocks(scatter())).toEqual(blocks(first));
    expect(first.notes[0]?.why).toContain("fixed seed");
  });
});

describe("what a preview cannot show", () => {
  it("lists run-time positions with their source line", () => {
    const body = [t.setBlockAt(t.locationOf(t.player()), stone)];
    const [remark] = run(body).skipped;
    expect(remark).toMatchObject({ what: "setBlockAt", count: 1 });
    expect(remark?.why).toContain("--at");
    expect(remark?.loc?.file).toContain("preview.test.ts");
    expect(blocks(run(body, { at: [3, 64, -2] }))).toEqual(["3,64,-2 stone"]);
  });

  it("lists effects it does not draw, once per statement", () => {
    const result = run([
      t.loopTimes(3, [t.spawnParticle("FLAME", at(0, 64, 0))]),
      t.send(t.player(), t.str("done")),
    ]);
    expect(result.skipped).toMatchObject([{ what: "spawnParticle", count: 3 }]);
    expect(run([t.spawnBlockDisplay(at(0, 64, 0), "stone")]).skipped).toMatchObject([
      { what: "display entity", why: "entities are not drawn" },
    ]);
  });

  it("lists loops of unknown length instead of guessing one", () => {
    const result = run([t.loopTimes(t.variable("n"), [place(0, 64, 0)])]);
    expect(blocks(result)).toEqual([]);
    expect(result.skipped[0]?.why).toContain("the loop is left out");
  });
});

describe("choosing what to preview", () => {
  it("runs every entry in source order, or only the chosen ones", () => {
    const sources = [{ name: "world.ts", script: worldScript }];
    expect(entryLabels(sources)).toContain("/wbuild");
    const here: EvaluateOptions = { at: [0, 64, 0] };
    expect(blocks(evaluate(sources, here))).toEqual([]); // /wraze clears /wbuild
    expect(blocks(evaluate(sources, { ...here, run: ["/wbuild"] }))).toEqual([
      "2,64,0 stone",
      "2,65,0 gold_block",
    ]);
    expect(() => evaluate(sources, { run: ["/nope"] })).toThrow(/this script has: .*\/wbuild/);
  });

  it("passes command arguments", () => {
    const tower = t.command(
      "tower",
      [t.cmdArg("integer"), t.cmdArg("text")],
      [
        t.loopTimes(t.argument(1), [
          t.setBlockAt(at(0, t.plus(t.num(63), t.loopValue()), 0), t.argument(2)),
        ]),
      ],
    );
    const result = preview([tower], { run: ["/tower 2 gold block"] });
    expect(blocks(result)).toEqual(["0,64,0 gold_block", "0,65,0 gold_block"]);
    expect(preview([tower]).skipped[0]?.why).toContain("--run");
  });

  it("takes an argument left out of --run as unset when it is optional", () => {
    const tower = (optional: boolean): Top =>
      t.command(
        "tower",
        [t.cmdArg("integer", optional)],
        [
          t.ifElse(
            t.isSet(t.argument(1)),
            [t.setBlockAt(at(0, t.argument(1), 0), stone)],
            [place(0, 64, 0)],
          ),
        ],
      );
    const unset = preview([tower(true)], { run: ["/tower"] });
    expect(blocks(unset)).toEqual(["0,64,0 stone"]);
    expect([...unset.notes, ...unset.skipped]).toEqual([]);
    expect(preview([tower(false)], { run: ["/tower"] }).skipped[0]?.why).toContain("--run");
    expect(preview([tower(true)]).skipped[0]?.why).toContain("--run");
  });

  it("shows the paint example completely", () => {
    const result = evaluate([{ name: "paint.ts", script: paintScript }], { at: [0, 64, 0] });
    expect(blocks(result)).toHaveLength(98);
    // The one paint whose far corner has no world paints
    // nothing in the engine, so the preview skips just it.
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0]?.what).toBe("paint");
  });
});

describe("preview of table keys", () => {
  it("canonicalizes a literal numeric key but uses a runtime text key verbatim", () => {
    const nums = t.table("previewnums", { "5": 50, "0x10": 99 });
    const result = preview(
      [
        nums,
        t.command("go", null, [
          t.set(t.variable("want"), "05"),
          // Literal "05" and 16 address their entries.
          t.ifElse(t.equals(nums.get("05"), t.num(50)), [place(0, 64, 0)]),
          t.ifElse(t.equals(nums.get(16), t.num(99)), [place(1, 64, 0)]),
          // The text "05" arriving from a variable misses, as under Skript.
          t.ifElse(t.equals(nums.get(t.variable("want")), t.num(50)), [place(2, 64, 0)]),
        ]),
      ],
      { run: ["/go"] },
    );
    expect(blocks(result)).toEqual(["0,64,0 stone", "1,64,0 stone"]);
  });
});

describe("block colors", () => {
  it("covers the blocks of 1.21.11", () => {
    // The count is the server's own (its generated blocks report).
    const names = new Set(knownBlockNames());
    expect(names.size).toBe(1166);
    for (const name of ["stone", "oak_stairs", "copper_bars", "air", "water", "red_wall_banner"]) {
      expect(names).toContain(name);
    }
  });
});
