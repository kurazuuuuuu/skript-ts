package net.krz.skriptts;

import net.krz.skriptts.api.Extension;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.WorldBorder;

/** The border of a world, with the limits measured under Skript 2.17.1 on Paper 1.21.11. */
final class WorldBorders {
    private static final int TICKS_PER_SECOND = 20;

    private WorldBorders() {
    }

    static void register(Extension builtins) {
        builtins
                .statement("setBorderSize", call -> {
                    World world = call.world("world");
                    Double size = call.number("size");
                    if (world == null || size == null || size.isNaN()) return;
                    WorldBorder border = world.getWorldBorder();
                    double to = Math.clamp(size, 1, border.getMaxSize());
                    long ticks = call.value("over") instanceof Timespan over ? wholeSeconds(over) : 0;
                    if (ticks == 0) {
                        border.setSize(to);
                    } else {
                        border.changeSize(to, ticks);
                    }
                })
                .statement("setBorderCenter", call -> {
                    World world = call.world("world");
                    // A worldless center has no value, as before
                    // worldless locations existed.
                    if (world == null || !(call.value("center") instanceof Location center)
                            || center.getWorld() == null) return;
                    WorldBorder border = world.getWorldBorder();
                    double max = border.getMaxCenterCoordinate();
                    double x = Math.clamp(center.getX(), -max, max);
                    double z = Math.clamp(center.getZ(), -max, max);
                    if (!Double.isNaN(x) && !Double.isNaN(z)) border.setCenter(x, z);
                })
                .expression("borderSize", call -> {
                    World world = call.world("world");
                    return world == null ? null : world.getWorldBorder().getSize();
                })
                .expression("borderCenter", call -> {
                    World world = call.world("world");
                    return world == null ? null : world.getWorldBorder().getCenter();
                });
    }

    /** Skript counts whole seconds and drops the rest: 1.9 seconds are 20 ticks, 0.9 none. */
    private static long wholeSeconds(Timespan over) {
        long most = Integer.MAX_VALUE / TICKS_PER_SECOND;
        long seconds = over.eternal ? most : Math.clamp(over.ms / 1000, 0L, most);
        return seconds * TICKS_PER_SECOND;
    }
}
