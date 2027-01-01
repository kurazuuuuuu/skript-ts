package net.krz.skriptts;

import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.block.BlockFace;
import org.bukkit.block.data.BlockData;
import org.bukkit.block.data.MultipleFacing;
import org.bukkit.block.data.type.Fence;
import org.bukkit.block.data.type.GlassPane;
import org.bukkit.block.data.type.RedstoneWire;
import org.bukkit.block.data.type.Wall;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static net.krz.skriptts.Values.*;

/**
 * Filling a box in one step. It must not freeze the server, so it does
 * nothing at all when the box is too large or would have to load a chunk.
 */
final class FillBlocksFeature extends Feature {
    /**
     * The most blocks one fill may cover, so that it takes about one tick
     * at worst: without updates a whole chunk, with them as many as the
     * command `fill`. Also in docs/reference/fill-blocks.md and src/preview/evaluate.ts.
     */
    private static final int LIMIT = 100_000;
    private static final int LIMIT_WITH_UPDATES = 32_768;

    /** How far from a change a block can react at once: redstone wire looks two blocks away. */
    private static final int UPDATE_REACH = 2;

    /** Minecraft has no blocks farther out. */
    private static final double WORLD_EDGE = 30_000_000;

    private double lastCount;

    /** Why fills changed nothing, as far as the log says it already. */
    private final Set<String> warned = new HashSet<>();

    FillBlocksFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("fillBlocks", (stmt, ctx, cont) -> {
            Location from = asLocation(evalExpr(node(stmt.get("from")), ctx));
            Location to = asLocation(evalExpr(node(stmt.get("to")), ctx));
            Material material = engine.materialOf(evalExpr(node(stmt.get("item")), ctx));
            lastCount = from == null || to == null || material == null || !material.isBlock()
                    ? 0
                    : fill(from, to, material, Boolean.TRUE.equals(stmt.get("physics")));
            cont.run();
        });
        on.expression("lastFillCount", (expr, ctx) -> lastCount);
    }

    /** Fill the box between two corners, and return how many blocks changed. */
    private int fill(Location from, Location to, Material material, boolean physics) {
        World world = from.isWorldLoaded() ? from.getWorld() : null;
        if (world == null || !world.equals(to.getWorld()) || !inReach(from) || !inReach(to)) return 0;
        int x0 = Math.min(from.getBlockX(), to.getBlockX());
        int x1 = Math.max(from.getBlockX(), to.getBlockX());
        int z0 = Math.min(from.getBlockZ(), to.getBlockZ());
        int z1 = Math.max(from.getBlockZ(), to.getBlockZ());
        int y0 = Math.max(Math.min(from.getBlockY(), to.getBlockY()), world.getMinHeight());
        int y1 = Math.min(Math.max(from.getBlockY(), to.getBlockY()), world.getMaxHeight() - 1);
        if (y0 > y1) return 0;
        // As a double, because the corners can be anywhere.
        double size = (x1 - (double) x0 + 1) * (z1 - (double) z0 + 1) * (y1 - y0 + 1);
        int limit = physics ? LIMIT_WITH_UPDATES : LIMIT;
        if (size > limit) {
            warnOnce("size", String.format("it covers %.0f blocks, and the limit is %d", size, limit));
            return 0;
        }
        // A block that reacts looks at its neighbours, which loads them.
        int reach = physics ? UPDATE_REACH : 0;
        for (int cx = x0 - reach >> 4; cx <= x1 + reach >> 4; cx++) {
            for (int cz = z0 - reach >> 4; cz <= z1 + reach >> 4; cz++) {
                if (!world.isChunkLoaded(cx, cz)) {
                    warnOnce("chunk", "chunk " + cx + ", " + cz + " of '" + world.getName() + "' is not loaded");
                    return 0;
                }
            }
        }
        BlockData data = material.createBlockData();
        boolean air = material.isAir(); // every kind of air is the same
        int changed = 0;
        for (int y = y0; y <= y1; y++) {
            for (int x = x0; x <= x1; x++) {
                for (int z = z0; z <= z1; z++) {
                    Block block = world.getBlockAt(x, y, z);
                    BlockData wanted = data;
                    if (block.getType() == material) {
                        BlockData current = block.getBlockData();
                        if (physics) wanted = joined(data, current);
                        if (current.equals(wanted)) continue;
                    } else if (air && block.getType().isAir()) {
                        continue;
                    }
                    Blocks.emptyBefore(material, block);
                    block.setBlockData(wanted, physics);
                    changed++;
                }
            }
        }
        return changed;
    }

    /** Whether a corner is where blocks can be. Farther out, the block coordinates would overflow. */
    private static boolean inReach(Location corner) {
        return Math.abs(corner.getX()) <= WORLD_EDGE && Math.abs(corner.getZ()) <= WORLD_EDGE;
    }

    /**
     * The state to write over the same block: with what the block has from
     * its neighbours. The server works that out for the blocks around a
     * write, but not for the written block, which would stand alone.
     */
    private static BlockData joined(BlockData data, BlockData current) {
        BlockData result = data.clone();
        if (result instanceof MultipleFacing to && (result instanceof Fence || result instanceof GlassPane)) {
            MultipleFacing from = (MultipleFacing) current;
            for (BlockFace face : from.getAllowedFaces()) to.setFace(face, from.hasFace(face));
        } else if (result instanceof Wall to) {
            Wall from = (Wall) current;
            for (BlockFace face : List.of(BlockFace.NORTH, BlockFace.EAST, BlockFace.SOUTH, BlockFace.WEST)) {
                to.setHeight(face, from.getHeight(face));
            }
            to.setUp(from.isUp());
        } else if (result instanceof RedstoneWire to) {
            RedstoneWire from = (RedstoneWire) current;
            for (BlockFace face : from.getAllowedFaces()) to.setFace(face, from.getFace(face));
            to.setPower(from.getPower());
        }
        return result;
    }

    private void warnOnce(String reason, String detail) {
        if (warned.add(reason)) {
            logger.warning("skript-ts: fillBlocks changed nothing: " + detail
                    + " (later fills like this are not logged)");
        }
    }

    @Override
    void programEnds() {
        warned.clear();
    }
}
