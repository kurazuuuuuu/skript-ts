// ---------------------------------------------------------------------------
// Particle curves: build-time shapes a particle effect can follow.
//
// Everything here is plain build-time math (docs/libraries.md: a
// library can run while you build, as long as it only needs data
// that exists then). A curve is sampled into points when the script
// is built; the emitted statements then place particles at a fixed
// offset from a runtime centre (a player, a location variable), so
// no curve math runs on the server at all.
//
// A curve is anything with a getPoint(t) — structurally typed, so
// the curve classes of the `three` package (CatmullRomCurve3,
// CubicBezierCurve3, ...) can be passed as-is once the user's own
// project installs three as a devDependency; skript-ts itself does
// not depend on three (docs/libraries.md, "Tried": three's curve
// classes compute in plain Node with no DOM). A plain function
// `(t) => ({ x, y, z })` works too, and so does a ready-made point
// list (see fibonacciSphere).
// ---------------------------------------------------------------------------

/** A point in 3D space, as plain coordinates. */
export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/**
 * Anything that can give the point at parameter `t` (0 to 1 along
 * the curve), the shape of three.js's Curve.getPoint: extra
 * properties and methods are fine, and the point only has to carry
 * numeric x, y and z. Sampling calls `getPoint(t)` with no target
 * first — three.js curves fill a plain `{x, y, z}` target by
 * calling methods like `point.set(...)` on it and break, while
 * with no target they return a fresh point — and only a curve
 * that answers nothing finite is retried with a minimal target.
 */
export interface CurveLike {
  getPoint(t: number, optionalTarget?: Vec3Like): Vec3Like;
  /**
   * Whether the curve closes back on itself (a circle; three.js's
   * CatmullRomCurve3 built with closed=true carries this too).
   * Sampling defaults to it when no explicit `closed` is given.
   */
  closed?: boolean;
}

/** A curve, or a plain function giving the point at `t`. */
export type CurveInput = CurveLike | ((t: number) => Vec3Like);

function requireFinite(value: number, what: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new RangeError(`${what} must be a finite number, got ${String(value)}`);
  }
  return value;
}

function requirePoint(p: Vec3Like, what: string): Vec3Like {
  if (p === null || typeof p !== "object") {
    throw new RangeError(`${what} must be a point {x, y, z}, got ${String(p)}`);
  }
  return {
    x: requireFinite(p.x, `${what}.x`),
    y: requireFinite(p.y, `${what}.y`),
    z: requireFinite(p.z, `${what}.z`),
  };
}

/** Whether a curve declares itself closed (a circleCurve, a closed three.js curve, ...). */
function curveClosed(curve: CurveInput): boolean {
  return (
    curve !== null &&
    (typeof curve === "object" || typeof curve === "function") &&
    (curve as { closed?: unknown }).closed === true
  );
}

/** Round a coordinate for the emitted statement: four decimals keep `.sk`/IR text small without visible steps at particle scale. */
const roundCoord = (v: number): number => {
  const n = Math.round(v * 1e4) / 1e4;
  return n === 0 ? 0 : n; // keep -0 out of the emitted offsets
};

/**
 * Read one sampled point out of whatever a curve returned,
 * checking the shape. The curve is called without a target
 * first (see CurveLike); one that needs a target and answers
 * nothing finite is retried with a minimal stand-in carrying
 * set/copy beside x/y/z, which covers three.js-style targets.
 */
function readPoint(curve: CurveInput, t: number): Vec3Like {
  const finite = (v: unknown): v is Vec3Like =>
    v !== null &&
    typeof v === "object" &&
    Number.isFinite((v as Vec3Like).x) &&
    Number.isFinite((v as Vec3Like).y) &&
    Number.isFinite((v as Vec3Like).z);
  let raw: unknown;
  try {
    raw = typeof curve === "function" ? curve(t) : curve.getPoint(t);
  } catch {
    raw = undefined; // a curve that needs a target may throw without one; retried below
  }
  if (!finite(raw)) {
    const target = {
      x: 0,
      y: 0,
      z: 0,
      set(x: number, y: number, z: number) {
        this.x = x;
        this.y = y;
        this.z = z;
        return this;
      },
      copy(v: Vec3Like) {
        this.x = v.x;
        this.y = v.y;
        this.z = v.z;
        return this;
      },
    };
    raw =
      typeof curve === "function"
        ? (curve as (t: number, target: Vec3Like) => Vec3Like)(t, target)
        : curve.getPoint(t, target);
  }
  const p = requirePoint(raw as Vec3Like, `curve point at t=${String(t)}`);
  return { x: roundCoord(p.x), y: roundCoord(p.y), z: roundCoord(p.z) };
}

/** The options of sampleCurve. */
export interface SampleCurveOptions {
  /**
   * The curve closes back on itself (a circle): sample `points`
   * points at t = i/points, so the last point does not duplicate
   * the first. Without it the last point is the curve's end
   * (t = 1), at t = i/(points-1).
   */
  closed?: boolean;
}

/**
 * Sample a curve (or a `(t) => point` function) into `points`
 * points, evaluated now, at build time. `points` must be a
 * positive integer; one point samples the curve's start.
 */
export function sampleCurve(
  curve: CurveInput,
  points: number,
  options: SampleCurveOptions = {},
): Vec3Like[] {
  if (
    typeof curve !== "function" &&
    (curve === null || typeof curve !== "object" || typeof curve.getPoint !== "function")
  ) {
    throw new RangeError(
      "a particle curve must be a function (t) => point or an object with getPoint(t)",
    );
  }
  if (!Number.isInteger(points) || points < 1) {
    throw new RangeError(`sample points must be a positive integer, got ${String(points)}`);
  }
  const closed = options.closed ?? curveClosed(curve);
  const out: Vec3Like[] = [];
  for (let i = 0; i < points; i++) {
    const t = closed ? i / points : points === 1 ? 0 : i / (points - 1);
    out.push(readPoint(curve, t));
  }
  return out;
}

/** A horizontal circle of the given radius around the origin, at height `y` (0 by default). Sample it closed (see particleShape). */
export function circleCurve(radius: number, options: { y?: number } = {}): CurveLike {
  requireFinite(radius, "circle radius");
  if (radius < 0) throw new RangeError(`circle radius must be 0 or more, got ${String(radius)}`);
  const y = requireFinite(options.y ?? 0, "circle y");
  return {
    closed: true,
    getPoint: (t) => {
      const a = 2 * Math.PI * t;
      return { x: radius * Math.cos(a), y, z: radius * Math.sin(a) };
    },
  };
}

/** A helix rising from y=0 to y=`height` while winding `turns` times around the Y axis at the given radius. */
export function spiralCurve(radius: number, height: number, turns: number): CurveLike {
  requireFinite(radius, "spiral radius");
  if (radius < 0) throw new RangeError(`spiral radius must be 0 or more, got ${String(radius)}`);
  requireFinite(height, "spiral height");
  requireFinite(turns, "spiral turns");
  if (turns <= 0) throw new RangeError(`spiral turns must be more than 0, got ${String(turns)}`);
  return {
    getPoint: (t) => {
      const a = 2 * Math.PI * turns * t;
      return { x: radius * Math.cos(a), y: height * t, z: radius * Math.sin(a) };
    },
  };
}

/** The straight segment from `from` to `to`. */
export function lineCurve(from: Vec3Like, to: Vec3Like): CurveLike {
  const a = requirePoint(from, "line start");
  const b = requirePoint(to, "line end");
  return {
    getPoint: (t) => ({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
    }),
  };
}

/**
 * A Bézier curve through the given control points (de Casteljau):
 * two points are a straight line, three a quadratic curve, four
 * the familiar cubic one. The curve starts at the first point and
 * ends at the last.
 */
export function bezierCurve(...controlPoints: Vec3Like[]): CurveLike {
  if (controlPoints.length < 2) {
    throw new RangeError(
      `bezierCurve needs at least 2 control points, got ${String(controlPoints.length)}`,
    );
  }
  const pts = controlPoints.map((p, i) => requirePoint(p, `bezier control point ${String(i)}`));
  return {
    getPoint: (t) => {
      let level = pts;
      while (level.length > 1) {
        const next: Vec3Like[] = [];
        for (let i = 0; i + 1 < level.length; i++) {
          const a = level[i] as Vec3Like;
          const b = level[i + 1] as Vec3Like;
          next.push({
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
            z: a.z + (b.z - a.z) * t,
          });
        }
        level = next;
      }
      return level[0] as Vec3Like;
    },
  };
}

/**
 * A Catmull-Rom spline through the given points: the curve passes
 * through every point (unlike a Bézier, whose middle points only
 * pull), starting at the first and ending at the last. Two points
 * are a straight line. This is the uniform Catmull-Rom (end
 * points duplicated); three.js's CatmullRomCurve3 defaults to the
 * centripetal variant, so a curve worked out there shapes
 * slightly differently here — pass such a curve to particleShape
 * directly when the exact three.js shape matters.
 */
export function catmullRomCurve(points: Vec3Like[], options: { closed?: boolean } = {}): CurveLike {
  if (!Array.isArray(points) || points.length < 2) {
    throw new RangeError(
      `catmullRomCurve needs at least 2 points, got ${Array.isArray(points) ? String(points.length) : String(points)}`,
    );
  }
  const closed = options.closed ?? false;
  const pts = points.map((p, i) => requirePoint(p, `catmullRom point ${String(i)}`));
  // Open: duplicate the ends. Closed: wrap around (last -> first -> second ...),
  // and the final segment runs from the last point back to the first.
  const extended: Vec3Like[] = closed
    ? [pts[pts.length - 1] as Vec3Like, ...pts, pts[0] as Vec3Like, pts[1] as Vec3Like]
    : [pts[0] as Vec3Like, ...pts, pts[pts.length - 1] as Vec3Like];
  return {
    ...(closed ? { closed: true } : {}),
    getPoint: (t) => {
      const segments = closed ? pts.length : pts.length - 1;
      const at = Math.min(Math.max(t, 0), 1) * segments;
      const i = Math.min(Math.floor(at), segments - 1);
      const u = at - i;
      const p0 = extended[i] as Vec3Like;
      const p1 = extended[i + 1] as Vec3Like;
      const p2 = extended[i + 2] as Vec3Like;
      const p3 = extended[i + 3] as Vec3Like;
      const blend = (a: number, b: number, c: number, d: number): number =>
        0.5 *
        (2 * b +
          (-a + c) * u +
          (2 * a - 5 * b + 4 * c - d) * u * u +
          (-a + 3 * b - 3 * c + d) * u * u * u);
      return {
        x: blend(p0.x, p1.x, p2.x, p3.x),
        y: blend(p0.y, p1.y, p2.y, p3.y),
        z: blend(p0.z, p1.z, p2.z, p3.z),
      };
    },
  };
}

/**
 * `points` points spread evenly over the surface of a sphere of
 * the given radius (a Fibonacci sphere), ready to hand to
 * particleShape in place of a curve.
 */
export function fibonacciSphere(radius: number, points: number): Vec3Like[] {
  requireFinite(radius, "sphere radius");
  if (radius < 0) throw new RangeError(`sphere radius must be 0 or more, got ${String(radius)}`);
  if (!Number.isInteger(points) || points < 1) {
    throw new RangeError(`sphere points must be a positive integer, got ${String(points)}`);
  }
  const golden = Math.PI * (3 - Math.sqrt(5));
  const out: Vec3Like[] = [];
  for (let i = 0; i < points; i++) {
    const y = 1 - (2 * i + 1) / points;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const a = golden * i;
    out.push({
      x: roundCoord(radius * ring * Math.cos(a)),
      y: roundCoord(radius * y),
      z: roundCoord(radius * ring * Math.sin(a)),
    });
  }
  return out;
}
