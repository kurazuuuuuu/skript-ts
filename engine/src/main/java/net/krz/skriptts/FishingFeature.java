package net.krz.skriptts;

import static net.krz.skriptts.Values.*;

/** Fishing: the handlers of its node kinds, and what only they use. */
final class FishingFeature extends Feature {
    FishingFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        // The fishing wait / bite / angle setters (phase
        // 23): event values of fishing events. Outside them
        // there is no hook and the statement does nothing
        // (probed), and a value of the wrong type is ignored
        // like the original's failed change.
        on.statement("setFishingWaitTime", (stmt, ctx, cont) -> {
            if (ctx.fishingHook != null) {
                Object value = evalExpr(node(stmt.get("value")), ctx);
                if (value instanceof Timespan timespan) {
                    if ("min".equals(str(stmt.get("bound")))) {
                        ctx.fishingHook.setMinWaitTime(timespan.toTicksInt());
                    } else {
                        ctx.fishingHook.setMaxWaitTime(timespan.toTicksInt());
                    }
                }
            }
            cont.run();
        });
        on.statement("setFishingBiteTime", (stmt, ctx, cont) -> {
            if (ctx.fishingHook != null) {
                Object value = evalExpr(node(stmt.get("value")), ctx);
                if (value instanceof Timespan timespan) {
                    ctx.fishingHook.setTimeUntilBite(timespan.toTicksInt());
                }
            }
            cont.run();
        });
        on.statement("setFishingApproachAngle", (stmt, ctx, cont) -> {
            if (ctx.fishingHook != null) {
                Object value = evalExpr(node(stmt.get("value")), ctx);
                if (value instanceof Number number) {
                    float angle = (float) number.doubleValue();
                    if ("min".equals(str(stmt.get("bound")))) {
                        ctx.fishingHook.setMinLureAngle(angle);
                    } else {
                        ctx.fishingHook.setMaxLureAngle(angle);
                    }
                }
            }
            cont.run();
        });
        on.expression("hookedEntity", (expr, ctx) -> ctx.eventEntity);
        on.expression("fishingHook", (expr, ctx) -> ctx.fishingHook);
        on.expression("fishingWaitTime", (expr, ctx) -> ctx.fishingHook == null ? null
                : Timespan.ofTicks("min".equals(str(expr.get("bound")))
                        ? ctx.fishingHook.getMinWaitTime()
                        : ctx.fishingHook.getMaxWaitTime()));
        on.expression("fishingBiteTime", (expr, ctx) -> ctx.fishingHook == null ? null
                : Timespan.ofTicks(ctx.fishingHook.getTimeUntilBite()));
        on.expression("fishingApproachAngle", (expr, ctx) -> ctx.fishingHook == null ? null
                : ("min".equals(str(expr.get("bound")))
                        ? (double) ctx.fishingHook.getMinLureAngle()
                        : (double) ctx.fishingHook.getMaxLureAngle()));
        on.expression("eventFishingState", (expr, ctx) -> ctx.fishingState);
        on.expression("fishingState", (expr, ctx) -> str(expr.get("name")));
    }
}
