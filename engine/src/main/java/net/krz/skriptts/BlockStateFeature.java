package net.krz.skriptts;

import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.block.Block;
import org.bukkit.block.data.BlockData;

import java.util.HashSet;
import java.util.Set;

import static net.krz.skriptts.Values.*;

/**
 * Reading and writing a block's state as text, such as
 * "minecraft:oak_log[axis=x]". A place with no world (a location
 * built with a world that has no value) reads nothing and writes
 * nothing, as blockAt and setBlockAt do; a chunk that is not
 * loaded is reached through Location#getBlock, as there, which
 * loads it. Text that names no block state changes nothing: it
 * warns once per text (and once for a missing value) until the
 * program is loaded again, so a statement that runs every tick
 * cannot fill the log, and the statements after it still run.
 */
final class BlockStateFeature extends Feature {
    /** Texts (and the missing-value case) already warned about. */
    private final Set<String> warned = new HashSet<>();

    BlockStateFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.expression("blockDataOf", (expr, ctx) -> {
            Location at = asLocation(evalExpr(node(expr.get("location")), ctx));
            return at == null || at.getWorld() == null
                    ? null
                    : at.getBlock().getBlockData().getAsString();
        });
        on.statement("setBlockData", (stmt, ctx, cont) -> {
            Location at = asLocation(evalExpr(node(stmt.get("location")), ctx));
            Object value = evalExpr(node(stmt.get("data")), ctx);
            if (at == null || at.getWorld() == null) {
                warnOnce("place", "the place has no value or no world, so nothing is placed there");
            } else if (!(value instanceof String text)) {
                warnOnce("value", "the block data has no value, so nothing is placed");
            } else {
                BlockData data = blockData(text.strip());
                if (data != null) {
                    Block block = at.getBlock();
                    Blocks.emptyBefore(data.getMaterial(), block);
                    block.setBlockData(data, !Boolean.FALSE.equals(stmt.get("physics")));
                }
            }
            cont.run();
        });
    }

    /** The state a text names, or null (warned about once) when this server does not know it. */
    private BlockData blockData(String text) {
        try {
            return Bukkit.createBlockData(text);
        } catch (IllegalArgumentException e) {
            warnOnce("text:" + text, "'" + text + "' is not a block state this server knows,"
                    + " so nothing is placed");
            return null;
        }
    }

    private void warnOnce(String key, String detail) {
        // Past this many texts, silence rather than a log and a set
        // that grow without bound on arbitrary runtime strings.
        if (warned.size() >= 256) return;
        if (warned.add(key)) {
            logger.warning("skript-ts: setBlockData changed nothing: " + detail
                    + " (later writes like this are not logged)");
        }
    }

    @Override
    void programEnds() {
        warned.clear();
    }
}
