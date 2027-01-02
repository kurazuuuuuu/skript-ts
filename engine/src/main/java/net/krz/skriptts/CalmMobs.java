package net.krz.skriptts;

import com.destroystokyo.paper.entity.ai.Goal;
import org.bukkit.Bukkit;
import org.bukkit.NamespacedKey;
import org.bukkit.attribute.Attribute;
import org.bukkit.attribute.AttributeInstance;
import org.bukkit.attribute.AttributeModifier;
import org.bukkit.entity.Mob;
import org.bukkit.entity.memory.MemoryKey;

/**
 * Actors with {@code calm}: mobs without wishes of their own, which still
 * walk and look where the program tells them. {@code setAware(false)}
 * would stop the walking, too. Most mobs follow goals, which can be taken
 * away. The others, such as villagers and piglins, have a brain, which the
 * API cannot reach: it perceives nobody here, and {@link ActorsFeature}
 * refuses the walks and the targets it comes up with all the same.
 */
final class CalmMobs {
    /** Takes the follow range away, which is how far a brain perceives. */
    private static final AttributeModifier BLIND = new AttributeModifier(
            new NamespacedKey("skriptts", "calm"), -1, AttributeModifier.Operation.MULTIPLY_SCALAR_1);

    /** Whether the walk that starts right now is one of {@link #walk}. */
    private static boolean told;

    private CalmMobs() {
    }

    /** For a new body. */
    static void begin(Mob mob) {
        AttributeInstance range = mob.getAttribute(Attribute.FOLLOW_RANGE);
        // Only a brain: the range also limits how far any mob finds its way.
        if (range != null && Bukkit.getMobGoals().getAllGoals(mob).isEmpty()) range.addModifier(BLIND);
        keep(mob);
    }

    /** From time to time: a skeleton gets a new goal with each weapon, and a mob all of them in another world. */
    static void keep(Mob mob) {
        for (Goal<Mob> goal : Bukkit.getMobGoals().getAllGoals(mob)) {
            boolean swims = goal.getKey().getNamespacedKey().getKey().endsWith("float");
            if (!swims && !(goal instanceof LookGoal)) Bukkit.getMobGoals().removeGoal(mob, goal);
        }
        // Goats and frogs leap without a path. Any other mob ignores this.
        mob.setMemory(MemoryKey.LONG_JUMP_COOLING_DOWN, 100);
    }

    /** Send any mob somewhere for the program. A blind one gets its range back for finding the way; later changes of it do with 16, the least there is. */
    static void walk(Mob mob, Runnable start) {
        AttributeInstance range = mob.getAttribute(Attribute.FOLLOW_RANGE);
        boolean blind = range != null && range.getModifier(BLIND.getKey()) != null;
        if (blind) range.removeModifier(BLIND);
        told = true;
        try {
            start.run();
        } finally {
            told = false;
            if (blind) range.addModifier(BLIND);
        }
    }

    static boolean isTold() {
        return told;
    }
}
