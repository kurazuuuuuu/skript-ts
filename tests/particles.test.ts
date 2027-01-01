import { describe, expect, it, vi } from "vitest";
import {
  animateParticles,
  bezierCurve,
  catmullRomCurve,
  circleCurve,
  emit,
  emitIr,
  fibonacciSphere,
  isEngineOnlyScript,
  launchFirework,
  lineCurve,
  locationOf,
  particleShape,
  player,
  sampleCurve,
  spawnParticle,
  spawnParticles,
  spiralCurve,
} from "../src/index.js";
import type { Stmt } from "../src/index.js";
import { particlesScript } from "../examples/particles.js";
import { welcomeScript } from "../examples/welcome.js";

describe("Particles & fireworks (feedback D, engine-only)", () => {
  it("particles example is detected as engine-only, the v0 examples are not", () => {
    expect(isEngineOnlyScript(particlesScript)).toBe(true);
    expect(isEngineOnlyScript(welcomeScript)).toBe(false);
  });

  it("the IR keeps the builtin node kinds and their fields for the engine to dispatch on", () => {
    const ir = JSON.parse(emitIr(particlesScript)) as {
      body: { kind: string; body: Record<string, unknown>[] }[];
    };
    const stmts = ir.body.flatMap((t) => t.body);
    // The original three commands come first, in order; the shape
    // commands (/ring, /wave, /spiral) follow them.
    expect(stmts.slice(0, 7).map((s) => s.kind)).toEqual([
      "spawnParticle",
      "spawnParticle",
      "broadcast",
      "launchFirework",
      "broadcast",
      "launchFirework",
      "broadcast",
    ]);
    const kinds = stmts.map((s) => s.kind);
    expect(kinds.filter((k) => k === "wait")).toHaveLength(5); // spiral: 6 frames
    // One spawnParticles statement per frame: ring + guide + wave + spiral's 6 frames.
    expect(kinds.filter((k) => k === "spawnParticles")).toHaveLength(9);
    expect(kinds[kinds.length - 1]).toBe("broadcast");
    // The counted spawn carries its count; the defaulted one omits it.
    expect(stmts[0]).toMatchObject({ kind: "spawnParticle", particle: "FLAME", count: 10 });
    expect(stmts[1]).toMatchObject({ kind: "spawnParticle", particle: "HEART" });
    expect("count" in (stmts[1] ?? {})).toBe(false);
    // The full-option firework carries every option literally.
    expect(stmts[3]).toMatchObject({
      kind: "launchFirework",
      power: 1,
      colors: ["#FF0000", "#00FF00"],
      type: "BALL_LARGE",
      flicker: true,
      trail: true,
    });
    // The defaulted firework omits every option (engine defaults apply).
    expect(stmts[5]).toEqual({ kind: "launchFirework", location: stmts[5]?.["location"] });
  });

  it("the .sk emitter refuses engine-only constructs instead of guessing", () => {
    expect(() => emit(particlesScript)).toThrow(/Unhandled/);
  });

  it("particle names must be uppercase snake case", () => {
    const at = locationOf(player());
    expect(spawnParticle("FLAME", at).kind).toBe("spawnParticle");
    expect(spawnParticle("CRIT_PORTAL", at).kind).toBe("spawnParticle");
    expect(() => spawnParticle("flame", at)).toThrow(RangeError);
    expect(() => spawnParticle("Flame", at)).toThrow(RangeError);
    expect(() => spawnParticle("", at)).toThrow(RangeError);
    expect(() => spawnParticle("FLAME ", at)).toThrow(RangeError);
    expect(() => spawnParticle("FLAME__HEART", at)).toThrow(RangeError);
    expect(() => spawnParticle("_FLAME", at)).toThrow(RangeError);
    expect(() => spawnParticle("FLAME_", at)).toThrow(RangeError);
  });

  it("the particle count must be a finite number when given", () => {
    const at = locationOf(player());
    expect(spawnParticle("FLAME", at, 0).kind).toBe("spawnParticle");
    expect(spawnParticle("FLAME", at, -3).kind).toBe("spawnParticle");
    expect(() => spawnParticle("FLAME", at, Number.NaN)).toThrow(RangeError);
    expect(() => spawnParticle("FLAME", at, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("firework options validate their shapes", () => {
    const at = locationOf(player());
    expect(launchFirework(at).kind).toBe("launchFirework");
    expect(launchFirework(at, { colors: ["#ff0000", "#00FF00"] }).kind).toBe("launchFirework");
    expect(() => launchFirework(at, { colors: ["red"] })).toThrow(RangeError);
    expect(() => launchFirework(at, { colors: ["#FF00"] })).toThrow(RangeError);
    expect(() => launchFirework(at, { colors: ["FF0000"] })).toThrow(RangeError);
    expect(() => launchFirework(at, { colors: ["#GGGGGG"] })).toThrow(RangeError);
    expect(() => launchFirework(at, { type: "SPHERE" as never })).toThrow(RangeError);
    expect(() => launchFirework(at, { power: Number.NaN })).toThrow(RangeError);
    expect(() => launchFirework(at, { power: Number.POSITIVE_INFINITY })).toThrow(RangeError);
    // A negative power is a shape the engine clamps to 0, not a builder error.
    expect(launchFirework(at, { power: -2 }).kind).toBe("launchFirework");
    for (const type of ["BALL", "BALL_LARGE", "BURST", "CREEPER", "STAR"] as const) {
      expect(launchFirework(at, { type }).kind).toBe("launchFirework");
    }
  });

  it("spawnParticle takes dust color/size and validates them", () => {
    const at = locationOf(player());
    const plain = spawnParticle("DUST", at) as unknown as Record<string, unknown>;
    expect("dustColor" in plain).toBe(false);
    const dusty = spawnParticle("DUST", at, 3, {
      dust: { color: "#ff8800", size: 2 },
    }) as unknown as Record<string, unknown>;
    expect(dusty).toMatchObject({ dustColor: "#ff8800", dustSize: 2, count: 3 });
    expect(() => spawnParticle("DUST", at, 1, { dust: { color: "red" } })).toThrow(RangeError);
    expect(() => spawnParticle("DUST", at, 1, { dust: { color: "#FF0000", size: -1 } })).toThrow(
      RangeError,
    );
    expect(() =>
      spawnParticle("DUST", at, 1, { dust: { color: "#FF0000", size: Number.NaN } }),
    ).toThrow(RangeError);
  });
});

/** The baked [x, y, z] point triplets of a spawnParticles statement. */
function pointsOf(stmt: Stmt): readonly (readonly [number, number, number])[] {
  return (stmt as unknown as { points: readonly (readonly [number, number, number])[] }).points;
}

/** The per-point dust entries of a spawnParticles statement, if any. */
function dustOf(stmt: Stmt): readonly { color: string; size?: number }[] | undefined {
  return (stmt as unknown as { dust?: readonly { color: string; size?: number }[] }).dust;
}

describe("Particle curves (build-time sampling)", () => {
  it("circleCurve samples points on the radius, closed without duplicating the start", () => {
    const open = sampleCurve(circleCurve(2), 5, { closed: false });
    expect(open[0]).toEqual({ x: 2, y: 0, z: 0 });
    // Open sampling ends where it started (t=1), by design.
    expect(open[4]?.x).toBeCloseTo(2, 3);
    const closed = sampleCurve(circleCurve(2), 4, { closed: true });
    expect(closed).toHaveLength(4);
    for (const p of closed) expect(Math.hypot(p.x, p.z)).toBeCloseTo(2, 3);
    expect(closed[1]).toEqual({ x: 0, y: 0, z: 2 });
    expect(() => circleCurve(-1)).toThrow(RangeError);
    expect(() => circleCurve(Number.NaN)).toThrow(RangeError);
  });

  it("lineCurve interpolates its endpoints and midpoint", () => {
    const pts = sampleCurve(lineCurve({ x: 0, y: 0, z: 0 }, { x: 2, y: 4, z: -2 }), 3);
    expect(pts).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 2, z: -1 },
      { x: 2, y: 4, z: -2 },
    ]);
  });

  it("a curve's own closed flag applies by default; an explicit option wins", () => {
    // circleCurve is closed: sampling without {closed} does not duplicate the start.
    const ring = sampleCurve(circleCurve(2), 4);
    expect(ring[3]).toEqual({ x: 0, y: 0, z: -2 });
    const opened = sampleCurve(circleCurve(2), 4, { closed: false });
    expect(opened[3]?.x).toBeCloseTo(2, 3);
    // A three.js-shaped closed curve carries closed itself.
    const threeClosed = {
      closed: true,
      getPoint: (t: number) => ({
        x: Math.cos(2 * Math.PI * t),
        y: 0,
        z: Math.sin(2 * Math.PI * t),
      }),
    };
    expect(sampleCurve(threeClosed, 4)[1]).toEqual({ x: 0, y: 0, z: 1 });
    // particleShape inherits it too (no closed option given).
    const stmts = particleShape("FLAME", locationOf(player()), circleCurve(1), { points: 4 });
    expect(pointsOf(stmts[0] as Stmt)[3]).toEqual([0, 0, -1]);
  });

  it("catmullRomCurve with closed wraps back to the first point", () => {
    const curve = catmullRomCurve(
      [
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 1, z: 0 },
        { x: 2, y: 0, z: 0 },
      ],
      { closed: true },
    );
    expect(curve.closed).toBe(true);
    expect(curve.getPoint(1)).toEqual({ x: 0, y: 0, z: 0 });
    expect(curve.getPoint(0)).toEqual({ x: 0, y: 0, z: 0 });
    // Open by default: no closed flag.
    expect(
      catmullRomCurve([
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
      ]).closed,
    ).toBeUndefined();
  });

  it("a curve that throws without a target is retried with one", () => {
    const throwing = {
      getPoint(t: number, target?: { x: number; y: number; z: number }) {
        if (target === undefined) throw new Error("target required");
        target.x = t;
        target.y = 0;
        target.z = 0;
        return target;
      },
    };
    expect(sampleCurve(throwing, 2)).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
    ]);
  });

  it("spiralCurve rises and winds the given number of turns", () => {
    const pts = sampleCurve(spiralCurve(1, 3, 2), 9);
    expect(pts[0]).toEqual({ x: 1, y: 0, z: 0 });
    expect(pts[8]?.y).toBe(3);
    expect(pts[1]?.z).toBeCloseTo(1, 3); // 2 turns over 8 steps: step 1 (t=0.125) is a quarter turn in, at z=+radius
    expect(() => spiralCurve(1, 3, 0)).toThrow(RangeError);
  });

  it("bezierCurve starts and ends on its control points (cubic midpoint)", () => {
    const pts = sampleCurve(
      bezierCurve(
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 1, z: 0 },
        { x: 1, y: 1, z: 0 },
        { x: 1, y: 0, z: 0 },
      ),
      3,
    );
    expect(pts[0]).toEqual({ x: 0, y: 0, z: 0 });
    expect(pts[1]).toEqual({ x: 0.5, y: 0.75, z: 0 });
    expect(pts[2]).toEqual({ x: 1, y: 0, z: 0 });
    expect(() => bezierCurve({ x: 0, y: 0, z: 0 })).toThrow(RangeError);
  });

  it("catmullRomCurve passes through every given point", () => {
    const through = [
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 2, z: 0 },
      { x: 2, y: 0, z: 1 },
    ];
    const pts = sampleCurve(catmullRomCurve(through), 5);
    expect(pts[0]).toEqual(through[0]);
    expect(pts[2]).toEqual(through[1]);
    expect(pts[4]).toEqual(through[2]);
    expect(() => catmullRomCurve([{ x: 0, y: 0, z: 0 }])).toThrow(RangeError);
  });

  it("fibonacciSphere puts every point on the radius", () => {
    const pts = fibonacciSphere(3, 12);
    expect(pts).toHaveLength(12);
    for (const p of pts) expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(3, 2);
    expect(() => fibonacciSphere(1, 0)).toThrow(RangeError);
  });

  it("a plain (t) => point function is a curve", () => {
    const pts = sampleCurve((t) => ({ x: t, y: t * t, z: 0 }), 3);
    expect(pts).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: 0.5, y: 0.25, z: 0 },
      { x: 1, y: 1, z: 0 },
    ]);
  });

  it("a three.js-shaped curve class is accepted structurally (getPoint with a Vector3-like target)", () => {
    // Mirrors three's Curve<Vector3> surface: getPoint(t, optionalTarget?)
    // fills the target with set() when one is given.
    class FakeVector3 {
      constructor(
        public x = 0,
        public y = 0,
        public z = 0,
      ) {}
      set(x: number, y: number, z: number): this {
        this.x = x;
        this.y = y;
        this.z = z;
        return this;
      }
    }
    class FakeCurve {
      getPoint(t: number, optionalTarget?: FakeVector3): FakeVector3 {
        const p = optionalTarget ?? new FakeVector3();
        return p.set(t * 2, 1, Math.sin(t * Math.PI));
      }
    }
    const pts = sampleCurve(new FakeCurve(), 3);
    expect(pts[0]).toEqual({ x: 0, y: 1, z: 0 });
    expect(pts[1]?.x).toBe(1);
    expect(pts[2]?.x).toBe(2);
    // And it flows into particleShape without a cast (one statement, three points).
    const stmts = particleShape("END_ROD", locationOf(player()), new FakeCurve(), { points: 3 });
    expect(stmts).toHaveLength(1);
    expect(pointsOf(stmts[0] as Stmt)).toHaveLength(3);
  });

  it("a curve that only answers with a target is retried with one", () => {
    const needy = {
      getPoint(
        t: number,
        target?: { x: number; y: number; z: number },
      ): { x: number; y: number; z: number } | undefined {
        if (target === undefined) return undefined;
        target.x = t;
        target.y = 0;
        target.z = 0;
        return target;
      },
    };
    // The typed surface promises a point back; the retry is for
    // curves that break that promise at run time.
    expect(sampleCurve(needy as never, 2)).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
    ]);
  });

  it("sampling validates its inputs", () => {
    expect(() => sampleCurve(circleCurve(1), 0)).toThrow(RangeError);
    expect(() => sampleCurve(circleCurve(1), 2.5)).toThrow(RangeError);
    expect(() => sampleCurve(() => ({ x: Number.NaN, y: 0, z: 0 }), 2)).toThrow(RangeError);
    expect(() => sampleCurve(null as never, 2)).toThrow(RangeError);
    expect(sampleCurve(circleCurve(1), 1)).toEqual([{ x: 1, y: 0, z: 0 }]);
  });
});

describe("particleShape and animateParticles", () => {
  it("particleShape spawns one statement carrying every point at centre-plus-offset", () => {
    const stmts = particleShape("FLAME", locationOf(player()), circleCurve(2), {
      points: 4,
      closed: true,
      count: 3,
    });
    expect(stmts).toHaveLength(1);
    expect(stmts[0]?.kind).toBe("spawnParticles");
    expect(pointsOf(stmts[0] as Stmt)[0]).toEqual([2, 0, 0]);
    expect(pointsOf(stmts[0] as Stmt)[1]).toEqual([0, 0, 2]);
    expect(stmts[0]).toMatchObject({ count: 3 });
  });

  it("particleShape takes a ready point list (fibonacciSphere)", () => {
    const stmts = particleShape("END_ROD", locationOf(player()), fibonacciSphere(1, 5));
    expect(stmts).toHaveLength(1);
    expect(pointsOf(stmts[0] as Stmt)).toHaveLength(5);
  });

  it("a color function gives each point its own dust color", () => {
    const stmts = particleShape(
      "DUST",
      locationOf(player()),
      lineCurve({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }),
      {
        points: 2,
        color: (t) => (t < 0.5 ? "#FF0000" : "#00FF00"),
        size: 2,
      },
    );
    expect(dustOf(stmts[0] as Stmt)).toEqual([
      { color: "#FF0000", size: 2 },
      { color: "#00FF00", size: 2 },
    ]);
    // Size without a color defaults the dust to white.
    const sized = particleShape("DUST", locationOf(player()), circleCurve(1), {
      points: 1,
      size: 3,
    });
    expect(dustOf(sized[0] as Stmt)).toEqual([{ color: "#FFFFFF", size: 3 }]);
  });

  it("on a closed curve, a color function's along matches the sampling (last point is not 1)", () => {
    const seen: [number, number][] = [];
    particleShape("DUST", locationOf(player()), circleCurve(1), {
      points: 4,
      closed: true,
      color: (along, progress) => {
        seen.push([along, progress]);
        return "#FF0000";
      },
    });
    // A static shape has progress 0 throughout.
    expect(seen).toEqual([
      [0, 0],
      [0.25, 0],
      [0.5, 0],
      [0.75, 0],
    ]);
  });

  it("shapes stay put by default (speed 0); speed/spread pass through when given", () => {
    const at = locationOf(player());
    const still = particleShape("FLAME", at, circleCurve(1), { points: 2 });
    // Bukkit's plain-call default speed is 1 (particles scatter);
    // a shape pins it to 0 so the ring stays a ring.
    expect(still[0]).toMatchObject({ particleSpeed: 0, particleSpread: 0 });
    const moving = particleShape("FLAME", at, circleCurve(1), {
      points: 1,
      speed: 2,
      spread: 0.5,
    });
    expect(moving[0]).toMatchObject({ particleSpeed: 2, particleSpread: 0.5 });
    expect(() => particleShape("FLAME", at, circleCurve(1), { speed: -1 })).toThrow(RangeError);
    expect(() => particleShape("FLAME", at, circleCurve(1), { spread: Number.NaN })).toThrow(
      RangeError,
    );
    // The plain spawnParticle statement keeps its old look: no speed fields at all.
    expect(spawnParticle("FLAME", at)).not.toHaveProperty("particleSpeed");
    expect(spawnParticle("FLAME", at, 1, { speed: 0 })).toMatchObject({ particleSpeed: 0 });
    // Spread alone keeps the plain-call speed default, filled in by the builder:
    // 1 for ordinary particles, 0 for DUST (its established spawn speed).
    expect(spawnParticle("FLAME", at, 1, { spread: 0.5 })).toMatchObject({
      particleSpeed: 1,
      particleSpread: 0.5,
    });
    expect(spawnParticle("DUST", at, 1, { spread: 0.5 })).toMatchObject({
      particleSpeed: 0,
      particleSpread: 0.5,
    });
    expect(spawnParticle("DUST", at)).not.toHaveProperty("particleSpeed");
    expect(() => spawnParticle("FLAME", at, 1, { speed: -0.5 })).toThrow(RangeError);
  });

  it("spawnParticles validates its points and per-point dust", () => {
    const at = locationOf(player());
    const stmt = spawnParticles("DUST", at, [
      [1, 0, 0],
      [0, 2, 0],
    ]) as unknown as Record<string, unknown>;
    expect(stmt).toMatchObject({ kind: "spawnParticles", particle: "DUST" });
    expect(() => spawnParticles("DUST", at, [])).toThrow(RangeError);
    expect(() => spawnParticles("DUST", at, [[1, 0]] as never)).toThrow(RangeError);
    expect(() => spawnParticles("DUST", at, [[Number.NaN, 0, 0]])).toThrow(RangeError);
    expect(() =>
      spawnParticles("DUST", at, [[1, 0, 0]], {
        dust: [{ color: "#FF0000" }, { color: "#00FF00" }],
      }),
    ).toThrow(RangeError);
    expect(() => spawnParticles("DUST", at, [[1, 0, 0]], { dust: { color: "red" } })).toThrow(
      RangeError,
    );
    expect(() => spawnParticles("DUST", at, [[1, 0, 0]], { count: 1.5 })).toThrow(RangeError);
    // A single dust style applies to every point.
    const single = spawnParticles(
      "DUST",
      at,
      [
        [1, 0, 0],
        [0, 1, 0],
      ],
      {
        dust: { color: "#112233", size: 2 },
      },
    ) as unknown as { dust: unknown };
    expect(single.dust).toEqual([
      { color: "#112233", size: 2 },
      { color: "#112233", size: 2 },
    ]);
  });

  it("spawnParticles used directly warns under both budgets, without doubling the shape builders'", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const at = locationOf(player());
    try {
      // 2000 points in one call: past the per-tick budget (and under the points budget).
      spawnParticles(
        "FLAME",
        at,
        Array.from({ length: 2000 }, () => [0, 0, 0] as const),
      );
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("2000 particles in one tick"));
      warn.mockClear();
      // 15000 points in one call: past the baked-points budget.
      spawnParticles(
        "FLAME",
        at,
        Array.from({ length: 15000 }, () => [0, 0, 0] as const),
      );
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("15000 points"));
      warn.mockClear();
      // Through particleShape the same points warn once (the builder's
      // own warning), not once per frame statement.
      particleShape("FLAME", at, circleCurve(1), { points: 2000 });
      const tickWarnings = warn.mock.calls.filter(([m]) => String(m).includes("in one tick"));
      expect(tickWarnings).toHaveLength(1);
      warn.mockClear();
      animateParticles("FLAME", at, circleCurve(1), { points: 2000, frames: 3 });
      const animWarnings = warn.mock.calls.filter(([m]) => String(m).includes("in one tick"));
      expect(animWarnings).toHaveLength(1);
    } finally {
      warn.mockRestore();
    }
  });

  it("particles per point must be a whole number (the engine truncates fractions)", () => {
    const at = locationOf(player());
    expect(() => particleShape("FLAME", at, circleCurve(1), { count: 1.5 })).toThrow(RangeError);
    expect(() => particleShape("FLAME", at, circleCurve(1), { count: -1 })).toThrow(RangeError);
    expect(particleShape("FLAME", at, circleCurve(1), { points: 1, count: 0 })).toHaveLength(1);
  });

  it("color/size on a non-DUST particle warns at build time and is dropped", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const stmts = particleShape("FLAME", locationOf(player()), circleCurve(1), {
        points: 1,
        color: "#FF0000",
      });
      expect(stmts[0]).not.toHaveProperty("dust");
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it("animateParticles interleaves frames with waits and bakes rotation/scale per frame", () => {
    const stmts = animateParticles(
      "FLAME",
      locationOf(player()),
      lineCurve({ x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }),
      {
        points: 1,
        frames: 3,
        intervalTicks: 2,
        rotate: Math.PI / 2,
        scale: (t) => 1 + t,
      },
    );
    expect(stmts.map((s) => s.kind)).toEqual([
      "spawnParticles",
      "wait",
      "spawnParticles",
      "wait",
      "spawnParticles",
    ]);
    expect(pointsOf(stmts[0] as Stmt)[0]).toEqual([1, 0, 0]);
    // Frame 2 (t=0.5): a quarter turn about Y sends (1,0,0) to (0,0,-1), scaled by 1.5.
    expect(pointsOf(stmts[2] as Stmt)[0]).toEqual([0, 0, -1.5]);
    // Frame 3 (t=1): a half turn, scaled by 2.
    expect(pointsOf(stmts[4] as Stmt)[0]).toEqual([-2, 0, 0]);
  });

  it("reveal draws the shape on progressively", () => {
    const stmts = animateParticles("END_ROD", locationOf(player()), circleCurve(1), {
      points: 4,
      frames: 2,
      reveal: true,
    });
    // Frame 1 shows half the points, frame 2 all of them — one statement per frame.
    expect(stmts.map((s) => s.kind)).toEqual(["spawnParticles", "wait", "spawnParticles"]);
    expect(pointsOf(stmts[0] as Stmt)).toHaveLength(2);
    expect(pointsOf(stmts[2] as Stmt)).toHaveLength(4);
  });

  it("a color function sees (along, progress): gradient along the curve, moving over time", () => {
    const stmts = animateParticles(
      "DUST",
      locationOf(player()),
      lineCurve({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }),
      {
        points: 2,
        frames: 2,
        color: (along, progress) =>
          along < 0.5
            ? progress < 1
              ? "#FF0000"
              : "#00FF00"
            : progress < 1
              ? "#0000FF"
              : "#FFFF00",
      },
    );
    const frames = stmts.filter((s) => s.kind === "spawnParticles") as unknown as {
      dust?: { color: string }[];
    }[];
    expect(frames.map((f) => f.dust?.map((d) => d.color))).toEqual([
      ["#FF0000", "#0000FF"],
      ["#00FF00", "#FFFF00"],
    ]);
  });

  it("to and trail are carried, and trail belongs to TRAIL", () => {
    const at = locationOf(player());
    const trail = { target: at, color: "#FFD060", ticks: 20 };
    expect(spawnParticle("TRAIL", at, 1, { to: player(), trail })).toMatchObject({
      kind: "spawnParticle",
      to: { kind: "player" },
      trail,
    });
    expect(spawnParticles("FLAME", at, [[0, 0, 0]], { to: player() })).toMatchObject({
      to: { kind: "player" },
    });
    expect(
      animateParticles("FLAME", at, circleCurve(1), { frames: 2, points: 2, to: player() }).filter(
        (s) => "to" in s,
      ),
    ).toHaveLength(2);
    expect(spawnParticle("FLAME", at)).not.toHaveProperty("to");
    expect(() => spawnParticle("TRAIL", at)).toThrow(RangeError);
    expect(() => spawnParticle("FLAME", at, 1, { trail })).toThrow(RangeError);
    expect(() => spawnParticle("TRAIL", at, 1, { trail: { ...trail, ticks: 0 } })).toThrow(
      RangeError,
    );
    expect(() => spawnParticle("TRAIL", at, 1, { trail: { ...trail, color: "red" } })).toThrow(
      RangeError,
    );
    expect(() => spawnParticle("TRAIL", at, 1, { trail: { ...trail, color: "red" } })).toThrow(
      /trail color must be/,
    );
    expect(() => spawnParticle("TRAIL", at, 1, { trail: { ...trail, ticks: 1.5 } })).toThrow(
      RangeError,
    );
    // A TRAIL needs its own target, so the per-point builders refuse it.
    expect(() => spawnParticles("TRAIL", at, [[0, 0, 0]])).toThrow(RangeError);
    expect(() => particleShape("TRAIL", at, circleCurve(1))).toThrow(RangeError);
    expect(() => animateParticles("TRAIL", at, circleCurve(1), { frames: 2 })).toThrow(RangeError);
  });

  it("animation options validate", () => {
    const at = locationOf(player());
    expect(() => animateParticles("FLAME", at, circleCurve(1), { frames: 0 })).toThrow(RangeError);
    expect(() => animateParticles("FLAME", at, circleCurve(1), { frames: 1.5 })).toThrow(
      RangeError,
    );
    expect(() =>
      animateParticles("FLAME", at, circleCurve(1), { frames: 2, intervalTicks: 0 }),
    ).toThrow(RangeError);
    expect(() =>
      animateParticles("FLAME", at, circleCurve(1), { frames: 2, rotate: Number.NaN }),
    ).toThrow(RangeError);
    expect(() =>
      animateParticles("FLAME", at, circleCurve(1), { frames: 2, scale: () => Number.NaN }),
    ).toThrow(RangeError);
    // One frame is a static shape: one statement, no wait.
    expect(
      animateParticles("FLAME", at, circleCurve(1), { frames: 1, points: 2 }).map((s) => s.kind),
    ).toEqual(["spawnParticles"]);
  });

  it("warnings separate the per-tick load from the total points", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      // One tick: 2000 particles at once warns on the per-tick budget.
      particleShape("FLAME", locationOf(player()), circleCurve(1), { points: 2000 });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("2000 particles in one tick"));
      warn.mockClear();
      // 40 points over 50 frames: 2000 particles in total but only
      // 40 per tick and 2000 baked points — an ordinary effect, no warning.
      animateParticles("FLAME", locationOf(player()), circleCurve(1), { points: 40, frames: 50 });
      expect(warn).not.toHaveBeenCalled();
      // Baked-point total past the budget warns on file size instead,
      // with the per-tick figure (100) well under its budget.
      animateParticles("FLAME", locationOf(player()), circleCurve(1), { points: 100, frames: 150 });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("15000 points"));
      expect(warn).not.toHaveBeenCalledWith(expect.stringContaining("in one tick"));
      warn.mockClear();
      // reveal bakes about half of points × frames points (100 × 16 drawn
      // on is ~850 points), well under the total budget.
      animateParticles("FLAME", locationOf(player()), circleCurve(1), {
        points: 100,
        frames: 16,
        reveal: true,
      });
      expect(warn).not.toHaveBeenCalled();
      particleShape("FLAME", locationOf(player()), circleCurve(1), { points: 10 });
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it("the emitted example stays engine-only and carries waits in its IR", () => {
    expect(isEngineOnlyScript(particlesScript)).toBe(true);
    const ir = JSON.parse(emitIr(particlesScript)) as {
      body: { kind: string; body: Record<string, unknown>[] }[];
    };
    const stmts = ir.body.flatMap((t) => t.body);
    const shapeStmts = stmts.filter((s) => s.kind === "spawnParticles");
    expect(shapeStmts.length).toBeGreaterThan(0);
    const dustColors = shapeStmts.flatMap((s) =>
      ((s["dust"] as { color: string }[] | undefined) ?? []).map((d) => d.color),
    );
    expect(new Set(dustColors)).toEqual(new Set(["#FF8800", "#FF0088"]));
    expect(() => emit(particlesScript)).toThrow(/Unhandled/);
  });
});
