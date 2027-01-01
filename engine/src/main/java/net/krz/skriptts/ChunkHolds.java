package net.krz.skriptts;

import org.bukkit.World;
import org.bukkit.plugin.Plugin;
import org.bukkit.plugin.java.JavaPlugin;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Keeps chunks loaded for everybody in the engine who needs them. The server
 * knows only one ticket per plugin and chunk, so the last one to let go of a
 * chunk takes it back. For the main thread.
 */
final class ChunkHolds {

    private record Spot(UUID world, int x, int z) {
    }

    private final Map<Spot, Integer> holds = new HashMap<>();

    /** Keep a loaded chunk until it is released as often as it was held. */
    void hold(World world, int x, int z) {
        if (holds.merge(new Spot(world.getUID(), x, z), 1, Integer::sum) == 1) {
            world.addPluginChunkTicket(x, z, plugin());
        }
    }

    void release(World world, int x, int z) {
        if (holds.merge(new Spot(world.getUID(), x, z), -1, (a, b) -> a + b == 0 ? null : a + b) == null) {
            world.removePluginChunkTicket(x, z, plugin());
        }
    }

    private static Plugin plugin() {
        return JavaPlugin.getProvidingPlugin(ChunkHolds.class);
    }
}
