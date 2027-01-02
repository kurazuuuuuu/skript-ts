package net.krz.skriptts;

import io.papermc.paper.entity.LookAnchor;
import org.bukkit.Location;
import org.bukkit.entity.Entity;
import org.bukkit.entity.LivingEntity;
import org.bukkit.entity.Mob;
import org.bukkit.entity.Player;

import static net.krz.skriptts.Values.*;

/**
 * Steering mobs: the handlers of its node kinds. What happens to an
 * entity or a target that is gone or in another world was measured on
 * Skript 2.17.1.
 */
final class MobControlFeature extends Feature {
    MobControlFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("lookAt", (stmt, ctx, cont) -> {
            Object at = evalExpr(node(stmt.get("at")), ctx);
            Location place = asLocation(at);
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Entity entity
                    && place != null && place.isWorldLoaded()
                    && entity.getWorld().equals(place.getWorld())) {
                look(entity, at, place);
            }
            cont.run();
        });
        on.statement("moveTo", (stmt, ctx, cont) -> {
            Object to = evalExpr(node(stmt.get("to")), ctx);
            Object speed = evalExpr(node(stmt.get("speed")), ctx);
            Location dest = asLocation(to);
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Mob mob
                    && dest != null && dest.getWorld() != null) {
                // As in the original: a speed without a value is 1, and the
                // world of the destination is not looked at (but a
                // worldless one has no value to move to).
                double factor = speed instanceof Number number ? number.doubleValue() : 1;
                CalmMobs.walk(mob, () -> {
                    if (to instanceof LivingEntity goal) {
                        mob.getPathfinder().moveTo(goal, factor);
                    } else {
                        mob.getPathfinder().moveTo(dest, factor);
                    }
                });
            }
            cont.run();
        });
        on.statement("setTargetOf", (stmt, ctx, cont) -> {
            Object victim = stmt.get("victim") == null
                    ? null
                    : evalExpr(node(stmt.get("victim")), ctx);
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Mob mob) {
                mob.setTarget(victim instanceof LivingEntity living ? living : null);
            }
            cont.run();
        });
        on.statement("setNoDamageTicks", (stmt, ctx, cont) -> {
            Object time = evalExpr(node(stmt.get("time")), ctx);
            if (evalExpr(node(stmt.get("target")), ctx) instanceof LivingEntity living) {
                living.setNoDamageTicks(time instanceof Timespan span ? wholeTicks(span) : 0);
            }
            cont.run();
        });
        on.expression("distanceBetween", (expr, ctx) -> {
            Location left = asLocation(evalExpr(node(expr.get("left")), ctx));
            Location right = asLocation(evalExpr(node(expr.get("right")), ctx));
            return left == null || right == null || left.getWorld() == null
                    || !left.getWorld().equals(right.getWorld())
                    ? null
                    : left.distance(right);
        });
    }

    /**
     * A mob keeps looking for five seconds. A player turns at once,
     * measured from the feet.
     */
    private static void look(Entity entity, Object at, Location place) {
        if (entity instanceof Mob mob) {
            LookGoal.give(mob, at instanceof Entity target ? target : null, place);
        } else if (entity instanceof Player player) {
            if (at instanceof Entity target) player.lookAt(target, LookAnchor.FEET, LookAnchor.EYES);
            else player.lookAt(place.getX(), place.getY(), place.getZ(), LookAnchor.FEET);
        }
    }

    /** The original cuts off a started tick here, where {@link Timespan#toTicks} rounds. */
    private static int wholeTicks(Timespan span) {
        return span.eternal ? Integer.MAX_VALUE : (int) Math.min(span.ms / 50, Integer.MAX_VALUE);
    }
}
