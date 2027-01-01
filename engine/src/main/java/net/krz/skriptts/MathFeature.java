package net.krz.skriptts;

import net.krz.skriptts.Engine.Ctx;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static net.krz.skriptts.Texts.*;
import static net.krz.skriptts.Values.*;

/** Math: the handlers of its node kinds, and what only they use. */
final class MathFeature extends Feature {
    MathFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.condition("chance", (cond, ctx) -> {
            // The chance condition (phase 28), as probed
            // against the real Skript 2.17.1: the value is a
            // fraction (the original's percent model — its
            // 50% literal is the number 0.5); a fresh draw is
            // compared against it on every check. A missing
            // or non-number value never succeeds, a value of
            // 1 or more always does, and NaN never does (the
            // comparison is false), matching the original.
            Object v = evalExpr(node(cond.get("value")), ctx);
            return v instanceof Number n
                    && java.util.concurrent.ThreadLocalRandom.current().nextDouble() < n.doubleValue();
        });
        on.expression("arith", (expr, ctx) -> evalArith(str(expr.get("op")),
                evalExpr(node(expr.get("left")), ctx), evalExpr(node(expr.get("right")), ctx)));
        on.expression("randomNumber", (expr, ctx) -> randomBetween(
                evalExpr(node(expr.get("min")), ctx), evalExpr(node(expr.get("max")), ctx), false));
        on.expression("randomInteger", (expr, ctx) -> randomBetween(
                evalExpr(node(expr.get("min")), ctx), evalExpr(node(expr.get("max")), ctx), true));
        on.expression("math", (expr, ctx) -> evalMath(expr, ctx));
    }

    /**
     * The random draws (phase 28), as probed against the real
     * Skript 2.17.1: both bounds must be numbers — a missing or
     * non-number bound yields no value, and so does one that is
     * infinite or no number (NaN) — and reversed bounds are
     * swapped before drawing. A random number is uniform over
     * the range (equal bounds yield the bound itself). A random
     * integer draws uniformly over the whole numbers inside the
     * closed range — the lower bound fits up (ceil) and the
     * upper bound fits down (floor): between 1.5 and 3.5 draws
     * from {2, 3}, between -3.5 and -1.5 from {-3, -2}. When no
     * whole number fits (between 1.2 and 1.8) the result is no
     * value, not an error. Every evaluation draws fresh; there
     * is no seed, exactly like the original.
     */
    private static Object randomBetween(Object lo, Object hi, boolean integer) {
        if (!(lo instanceof Number a) || !(hi instanceof Number b)) return null;
        double min = a.doubleValue(), max = b.doubleValue();
        if (!Double.isFinite(min) || !Double.isFinite(max)) return null;
        if (min > max) {
            double t = min;
            min = max;
            max = t;
        }
        java.util.concurrent.ThreadLocalRandom rng = java.util.concurrent.ThreadLocalRandom.current();
        if (!integer) {
            return min == max ? min : min + rng.nextDouble() * (max - min);
        }
        long loL = (long) Math.ceil(min), hiL = (long) Math.floor(max);
        if (loL > hiL) return null;
        if (loL == hiL) return (double) loL;
        if (hiL == Long.MAX_VALUE) {
            // nextLong's bound is exclusive and would overflow;
            // fall back to a double-span draw over the same range.
            return (double) (loL + (long) (rng.nextDouble() * ((double) hiL - (double) loL + 1.0)));
        }
        return (double) rng.nextLong(loL, hiL + 1);
    }

    /**
     * The built-in math functions (phase 29), as probed against
     * the real Skript 2.17.1. Every function yields no value when
     * its operand is missing or not a number — a numeric text
     * does NOT count as a number here. floor and ceil return
     * whole numbers (a long, saturating exactly like a Java
     * {@code (long)} cast of the floored double: floor(NaN) is
     * 0, floor(Infinity) is Long.MAX_VALUE, floor(1e19) clamps
     * to Long.MAX_VALUE). abs and sqrt are the plain double
     * operations; the root of a negative value is NaN.
     *
     * <p>min and max look at every entry of an argument that is a
     * list, and consider only the numbers —
     * missing and non-number arguments drop out silently, so
     * min(unset, 5) is 5 — and return the winning argument. A
     * NaN candidate loses to any non-NaN candidate in either
     * position; if every candidate is NaN the result is NaN;
     * with no numeric candidate the result has no value.
     *
     * <p>round is the subtle one (all rules probed):
     * <ul>
     *   <li>The places argument defaults to 0; a missing or
     *       non-number places counts as 0, and a fractional
     *       places truncates toward zero (round(1.2345, 2.9)
     *       rounds at 2 places). With NaN places only a
     *       whole number stays, and any other becomes NaN.</li>
     *   <li>places == 0 (and the one-argument form):
     *       {@code Math.floor(x + 0.5)} on doubles — halves round
     *       toward positive infinity, so round(-2.5) is -2 and
     *       round(-0.5) is 0; NaN stays NaN and the infinities
     *       stay infinite.</li>
     *   <li>places &gt; 0: the value's decimal representation
     *       (Double.toString) is rounded at that many digits
     *       with halves away from zero — round(2.675, 2) is
     *       2.68, round(1.005, 2) is 1.01, round(-0.125, 2) is
     *       -0.13. Beyond 400 places a double's shortest decimal
     *       form cannot change, so the value returns as-is.</li>
     *   <li>places &lt; 0: an integral-typed value (a long)
     *       passes through unchanged — round(15, -1) is 15.
     *       Any other value is first rounded to a whole number
     *       by the places == 0 rule, then that whole number is
     *       rounded to the 10^|places| place by the same rule:
     *       round(14.9, -1) is 20, round(123.456, -1) is 120,
     *       round(-14.9, -1) is -10. Note the engine's own
     *       number literals and command arguments are doubles,
     *       so an integral value produced by a literal follows
     *       the double path here (round(15, -1) evaluates to 20
     *       under the engine, 15 under Skript, where the literal
     *       is a long) — the one documented divergence of this
     *       slice, recorded in docs/reference.md.</li>
     * </ul>
     */
    private Object evalMath(Map<String, Object> expr, Ctx ctx) {
        String fn = str(expr.get("fn"));
        if (fn == null) return null;
        List<Object> argNodes = list(expr.get("args"));
        List<Object> values = new ArrayList<>(argNodes.size());
        for (Object argNode : argNodes) {
            values.add(evalExpr(node(argNode), ctx));
        }
        return switch (fn) {
            case "floor", "ceil", "abs", "sqrt" -> {
                Object v = values.isEmpty() ? null : values.get(0);
                if (!(v instanceof Number n)) yield null;
                double x = n.doubleValue();
                yield switch (fn) {
                    case "floor" -> (long) Math.floor(x);
                    case "ceil" -> (long) Math.ceil(x);
                    case "abs" -> Math.abs(x);
                    default -> Math.sqrt(x);
                };
            }
            case "min", "max" -> {
                boolean isMin = "min".equals(fn);
                Object best = null;
                double bestValue = 0;
                for (Object v : spread(values)) {
                    if (!(v instanceof Number n)) continue;
                    double candidate = n.doubleValue();
                    if (best == null
                            || (Double.isNaN(bestValue) && !Double.isNaN(candidate))
                            || (!Double.isNaN(candidate)
                                    && (isMin ? candidate < bestValue : candidate > bestValue))) {
                        best = v;
                        bestValue = candidate;
                    }
                }
                yield best;
            }
            case "round" -> {
                Object v = values.isEmpty() ? null : values.get(0);
                if (!(v instanceof Number n)) yield null;
                Object p = values.size() > 1 ? values.get(1) : null;
                if (p instanceof Number pn && Double.isNaN(pn.doubleValue())) {
                    yield n.doubleValue() == Math.rint(n.doubleValue()) ? n : Double.NaN;
                }
                int places = p instanceof Number pn ? (int) pn.doubleValue() : 0;
                yield evalRound(n, places);
            }
            default -> null;
        };
    }

    /** The values with the entries of each list among them in its place. */
    private static List<Object> spread(List<Object> values) {
        List<Object> out = new ArrayList<>(values.size());
        for (Object v : values) {
            if (v instanceof List<?> entries) out.addAll(entries);
            else out.add(v);
        }
        return out;
    }

    /** round() with the probed places rules — see {@link #evalMath}. */
    private static Object evalRound(Number n, int places) {
        double x = n.doubleValue();
        if (places == 0) {
            return Math.floor(x + 0.5);
        }
        if (places > 0) {
            if (!Double.isFinite(x) || places > 400) return x;
            return java.math.BigDecimal.valueOf(x)
                    .setScale(places, java.math.RoundingMode.HALF_UP)
                    .doubleValue();
        }
        // places < 0: integral-typed values pass through; other
        // values are rounded to a whole number first, then to
        // the 10^|places| place, both by the places == 0 rule.
        if (isIntegralNumber(n)) return n;
        double scale = Math.pow(10, -(double) places);
        double whole = Math.floor(x + 0.5);
        return Math.floor(whole / scale + 0.5) * scale;
    }
}
