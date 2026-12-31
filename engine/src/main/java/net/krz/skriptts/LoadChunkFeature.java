package net.krz.skriptts;

import org.bukkit.Chunk;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.plugin.Plugin;
import org.bukkit.plugin.java.JavaPlugin;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

import static net.krz.skriptts.Values.*;

/** Loading chunks in the background, while the trigger waits. */
final class LoadChunkFeature extends Feature {
    /** Minecraft has no blocks farther out. */
    private static final double WORLD_EDGE = 30_000_000;

    private record Spot(UUID world, int x, int z) {
    }

    /** How many loadChunk statements still keep a chunk: the server knows only one ticket per plugin and chunk. */
    private final Map<Spot, Integer> holds = new HashMap<>();

    LoadChunkFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("loadChunk", (stmt, ctx, cont) -> {
            Location at = asLocation(evalExpr(node(stmt.get("location")), ctx));
            if (at == null || !at.isWorldLoaded()
                    || !(Math.abs(at.getX()) < WORLD_EDGE && Math.abs(at.getZ()) < WORLD_EDGE)) {
                cont.run();
                return;
            }
            int radius = ((Number) stmt.get("radius")).intValue();
            long keepTicks = Math.max(1, Math.round(((Number) stmt.get("keepSeconds")).doubleValue() * 20));
            load(at, radius, keepTicks, cont);
        });
    }

    private void load(Location at, int radius, long keepTicks, Runnable cont) {
        Plugin plugin = JavaPlugin.getProvidingPlugin(LoadChunkFeature.class);
        World world = at.getWorld();
        int cx = at.getBlockX() >> 4;
        int cz = at.getBlockZ() >> 4;
        List<CompletableFuture<?>> loads = new ArrayList<>();
        List<Spot> held = new ArrayList<>();
        for (int x = cx - radius; x <= cx + radius; x++) {
            for (int z = cz - radius; z <= cz + radius; z++) {
                // Completes on the server's main thread.
                loads.add(world.getChunkAtAsync(x, z).thenAccept(chunk -> {
                    if (chunk != null && plugin.isEnabled()) held.add(hold(chunk, plugin));
                }));
            }
        }
        CompletableFuture.allOf(loads.toArray(CompletableFuture[]::new)).whenComplete((done, failure) -> {
            if (!plugin.isEnabled()) return; // the server stops
            if (failure != null) {
                logger.log(java.util.logging.Level.WARNING, "skript-ts: loadChunk could not load the chunk "
                        + cx + ", " + cz + " of '" + world.getName() + "'", failure);
            }
            // The time counts from here, so that the first chunks of a large
            // area are still there when the last one has come.
            engine.delayHost.runLater(1 + keepTicks, () -> held.forEach(spot -> release(world, spot, plugin)));
            // Through the scheduler, like `wait`: a failure in the rest of
            // the trigger is reported there, and a future would swallow it.
            engine.delayHost.runLater(1, cont);
        });
    }

    /** Keep a chunk loaded until it is released. */
    private Spot hold(Chunk chunk, Plugin plugin) {
        World world = chunk.getWorld();
        Spot spot = new Spot(world.getUID(), chunk.getX(), chunk.getZ());
        holds.merge(spot, 1, Integer::sum);
        // Also when it is held already: a world migration takes all tickets back.
        world.addPluginChunkTicket(spot.x(), spot.z(), plugin);
        return spot;
    }

    private void release(World world, Spot spot, Plugin plugin) {
        if (holds.merge(spot, -1, (a, b) -> a + b == 0 ? null : a + b) == null) {
            world.removePluginChunkTicket(spot.x(), spot.z(), plugin);
        }
    }
}
