package net.krz.skriptts;

import org.bukkit.Chunk;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.plugin.Plugin;
import org.bukkit.plugin.java.JavaPlugin;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;

import static net.krz.skriptts.Values.*;

/** Loading chunks in the background, while the trigger waits. */
final class LoadChunkFeature extends Feature {
    /** Minecraft has no blocks farther out. */
    private static final double WORLD_EDGE = 30_000_000;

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
        List<Chunk> held = new ArrayList<>();
        for (int x = cx - radius; x <= cx + radius; x++) {
            for (int z = cz - radius; z <= cz + radius; z++) {
                // Completes on the server's main thread.
                loads.add(world.getChunkAtAsync(x, z).thenAccept(chunk -> {
                    if (chunk == null || !plugin.isEnabled()) return;
                    engine.chunkHolds.hold(world, chunk.getX(), chunk.getZ());
                    held.add(chunk);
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
            engine.delayHost.runLater(1 + keepTicks, () -> held.forEach(
                    chunk -> engine.chunkHolds.release(world, chunk.getX(), chunk.getZ())));
            // Through the scheduler, like `wait`: a failure in the rest of
            // the trigger is reported there, and a future would swallow it.
            engine.delayHost.runLater(1, cont);
        });
    }
}
