package net.krz.skriptts;

import org.bukkit.Material;
import org.bukkit.block.Block;
import org.bukkit.block.data.BlockData;

/**
 * Tells when the light of a chunk that was just written has been worked out.
 *
 * <p>The server does that on another thread, and nothing in its API says
 * when it is done. A chunk let go of before that is saved with the old light,
 * and stays that way: light that changes later is not saved, and not worked
 * out again when the chunk is loaded. So a block that gives full light takes
 * the place of some air for a moment. The changes of one chunk are worked out
 * in order, so once the light there has come and gone, all that was written
 * before has been seen to as well.
 *
 * <p>Full light is the one level that tells: only a block that gives it has
 * it, whatever is around. And only air will do: nobody stands on it, nothing
 * hangs on it, and it has no contents to lose.
 */
final class LightMark {

    private static final int FULL = 15;
    /** Ticks without an answer, from which on the chunk is not waited for. */
    private static final int PATIENCE_TICKS = 200;
    private static final BlockData LIT = Material.LIGHT.createBlockData();

    private enum Step { DARK, LIT, GONE, SETTLED }

    private final Block block;
    private final BlockData air;
    private Step step = Step.DARK;
    private int waited;

    private LightMark(Block block) {
        this.block = block;
        this.air = block.getBlockData();
    }

    /** For the air at a block or, if there is none, the next above it; null if there is none either. */
    static LightMark from(Block block) {
        int top = block.getWorld().getMaxHeight();
        for (int y = block.getY(); y < top; y++) {
            Block at = block.getWorld().getBlockAt(block.getX(), y, block.getZ());
            if (at.getType().isAir()) return new LightMark(at);
        }
        return null;
    }

    /** One look, once per tick; true when the chunk can go. */
    boolean settled() {
        // A tick later, when the server knows that the chunk has to be saved again.
        if (step == Step.SETTLED) return true;
        // Not full at first, either: what was here before may have given full
        // light, and its going may still have to be worked out.
        if ((block.getLightFromBlocks() == FULL) != (step == Step.LIT)) {
            waited++;
            return false;
        }
        waited = 0;
        switch (step) {
            case DARK -> {
                // Somebody may have built here since: then it gets no answer.
                if (block.getType().isAir()) block.setBlockData(LIT, false);
                step = Step.LIT;
            }
            case LIT -> {
                restore();
                step = Step.GONE;
            }
            default -> step = Step.SETTLED;
        }
        return false;
    }

    boolean overdue() {
        return waited >= PATIENCE_TICKS;
    }

    /** Puts the air back, if there is still the light in its place. */
    void restore() {
        if (step == Step.LIT && block.getType() == Material.LIGHT) block.setBlockData(air, false);
    }
}
