package net.krz.skriptts;

import com.destroystokyo.paper.entity.ai.Goal;
import com.destroystokyo.paper.entity.ai.GoalKey;
import com.destroystokyo.paper.entity.ai.GoalType;
import java.util.EnumSet;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.NamespacedKey;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Mob;

/**
 * Keeps a mob's head on a place or on an entity for five seconds, ahead
 * of what the mob itself wants to look at: what "make ... look at ..."
 * was measured to do on Skript 2.17.1. A second call starts the five
 * seconds again with the new target; time without AI does not count.
 */
final class LookGoal implements Goal<Mob> {
    private static final GoalKey<Mob> KEY =
            GoalKey.of(Mob.class, new NamespacedKey("skriptts", "look_at"));
    /** Five seconds: a goal is ticked every other server tick. */
    private static final int TICKS = 50;

    private final Mob mob;
    /** Null while looking at {@link #place}. */
    private Entity target;
    private Location place;
    private int left;

    private LookGoal(Mob mob) {
        this.mob = mob;
    }

    /** {@code target} may be null: the mob then looks at {@code place}. */
    static void give(Mob mob, Entity target, Location place) {
        // A goal that is there is used again: this may run inside the
        // mob's own goals, from the event of an attack.
        LookGoal goal;
        if (Bukkit.getMobGoals().getGoal(mob, KEY) instanceof LookGoal known) {
            goal = known;
        } else {
            goal = new LookGoal(mob);
            Bukkit.getMobGoals().addGoal(mob, 0, goal);
        }
        goal.target = target;
        goal.place = place;
        goal.left = TICKS;
    }

    /**
     * False once the target is in another world, or its world is unloaded:
     * Paper throws when a mob looks there, and removes the mob for it.
     */
    @Override
    public boolean shouldActivate() {
        if (left == 0) return false;
        if (target != null) return mob.getWorld().equals(target.getWorld());
        return place.isWorldLoaded() && mob.getWorld().equals(place.getWorld());
    }

    @Override
    public void tick() {
        if (!shouldActivate()) return;
        left--;
        if (target == null) mob.lookAt(place);
        else mob.lookAt(target);
    }

    @Override
    public void stop() {
        if (left == 0) target = null;
    }

    @Override
    public GoalKey<Mob> getKey() {
        return KEY;
    }

    @Override
    public EnumSet<GoalType> getTypes() {
        return EnumSet.of(GoalType.LOOK);
    }
}
