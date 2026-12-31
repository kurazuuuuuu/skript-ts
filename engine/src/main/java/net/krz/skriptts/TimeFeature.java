package net.krz.skriptts;

import static net.krz.skriptts.Values.*;

/** Time: the handlers of its node kinds, and what only they use. */
final class TimeFeature extends Feature {
    TimeFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        // Timespan values and the fishing wait / bite /
        // angle expressions (phase 23): event values of
        // fishing events, like the hook itself — no value
        // outside them. Wait and bite times are the hook's
        // tick counts at 50 ms per tick; the angles are
        // plain numbers of degrees.
        on.expression("timespan", (expr, ctx) -> Timespan.literal(num(expr.get("amount")), str(expr.get("unit"))));
        // Dates (feedback C3): now is the evaluation moment;
        // the unix timestamp of a date is its epoch seconds
        // (fractional); unix date of a number builds the date
        // back; a difference is the absolute gap — a timespan
        // for two dates (see evalDifference). Wrong-typed or
        // missing operands have no value (all probed).
        on.expression("now", (expr, ctx) -> SkriptDate.now());
        on.expression("unixTimestamp", (expr, ctx) -> {
            Object date = evalExpr(node(expr.get("date")), ctx);
            return date instanceof SkriptDate d ? d.unixSeconds() : null;
        });
        on.expression("dateFromUnix", (expr, ctx) -> {
            Object seconds = evalExpr(node(expr.get("seconds")), ctx);
            return seconds instanceof Number n ? SkriptDate.fromUnixSeconds(n.doubleValue()) : null;
        });
        on.expression("difference", (expr, ctx) -> evalDifference(
                evalExpr(node(expr.get("left")), ctx),
                evalExpr(node(expr.get("right")), ctx)));
    }

    /**
     * The original's `difference between ... and ...` (feedback
     * C3, probed): two dates yield the absolute gap as a
     * timespan, two timespans yield their absolute gap (an
     * eternal side follows {@link Timespan#minus}: any eternal
     * operand keeps the result eternal), and two numbers yield
     * the absolute numeric difference. Mixed pairings and a
     * missing operand have no value.
     */
    private static Object evalDifference(Object a, Object b) {
        if (a == null || b == null) return null;
        if (a instanceof SkriptDate da && b instanceof SkriptDate db) {
            return da.differenceTo(db);
        }
        if (a instanceof Timespan ta && b instanceof Timespan tb) {
            return ta.compareTo(tb) >= 0 ? ta.minus(tb) : tb.minus(ta);
        }
        if (a instanceof Number na && b instanceof Number nb) {
            return Math.abs(na.doubleValue() - nb.doubleValue());
        }
        return null;
    }
}
