package net.krz.skriptts;

import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerFishEvent;

import static net.krz.skriptts.Values.*;

/** Fishing: the handlers of its node kinds, the server events it fires, and what only they use. */
final class FishingFeature extends Feature implements Listener {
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

    // ------------------------------------------------------------------
    // Fishing (phase 22): PlayerFishEvent states dispatch to the
    // state sub-events, and every state also fires the generic
    // state-change event with the state name the original prints
    // (all mapping pairs verified live against the real Skript).
    // The caught value exists only for the two catch states:
    // an Item entity for a fish (the event-entity and the
    // dropped-item values both), the hooked entity for an
    // entity catch. Fishing events have no event-item.
    // ------------------------------------------------------------------

    @EventHandler
    public void onFish(PlayerFishEvent event) {
        String kind = switch (event.getState()) {
            case FISHING -> "fishCast";
            case LURED -> "fishApproach";
            case BITE -> "fishBite";
            case CAUGHT_FISH -> "fishCaught";
            case CAUGHT_ENTITY -> "entityHooked";
            case IN_GROUND -> "hookInGround";
            case FAILED_ATTEMPT -> "fishEscape";
            case REEL_IN -> "fishReelIn";
        };
        String stateName = switch (event.getState()) {
            case FISHING -> "fishing line cast";
            case LURED -> "lured";
            case BITE -> "bite";
            case CAUGHT_FISH -> "fish caught";
            case CAUGHT_ENTITY -> "entity caught";
            case IN_GROUND -> "bobber in ground";
            case FAILED_ATTEMPT -> "fish escape";
            case REEL_IN -> "reel in";
        };
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.fishingState = stateName;
        ctx.fishingHook = event.getHook();
        ctx.cancellable = event;
        if (event.getCaught() != null) {
            ctx.eventEntity = event.getCaught();
            if (event.getCaught() instanceof org.bukkit.entity.Item item) {
                ctx.droppedItem = item;
            }
        }
        engine.fireEvent(kind, ctx, false);
        engine.fireEvent("fishingStateChange", ctx, false);
    }
}
