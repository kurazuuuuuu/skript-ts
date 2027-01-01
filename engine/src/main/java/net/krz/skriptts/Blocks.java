package net.krz.skriptts;

import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.block.Block;
import org.bukkit.block.BlockState;
import org.bukkit.block.Chest;
import org.bukkit.block.Furnace;
import org.bukkit.inventory.InventoryHolder;

import java.util.EnumMap;
import java.util.Map;

/** Writing blocks, where versions of Paper differ. */
final class Blocks {
    private Blocks() {
    }

    /**
     * Paper 1.21.11 lets the content of an overwritten container
     * disappear. Newer versions drop it (measured on 26.4.1).
     */
    private static final boolean CONTENT_DROPS = !Bukkit.getMinecraftVersion().startsWith("1.");

    /** Whether a material holds items, for those asked about so far. */
    private static final Map<Material, Boolean> HOLDS_ITEMS = new EnumMap<>(Material.class);

    /**
     * Call this before a material is written over a block, so that what the
     * block holds disappears with it on every version. Only where it is
     * needed: a comparator next to the block notices.
     */
    static void emptyBefore(Material written, Block block) {
        Material old = block.getType();
        if (!CONTENT_DROPS || old == written || !written.isBlock()) return;
        if (!HOLDS_ITEMS.computeIfAbsent(old,
                type -> type.createBlockData().createBlockState() instanceof InventoryHolder)) return;
        BlockState state = block.getState(false);
        if (state instanceof Chest chest) {
            chest.getBlockInventory().clear(); // not the other half of a double chest
        } else if (state instanceof InventoryHolder holder) {
            holder.getInventory().clear();
        }
        if (state instanceof Furnace furnace) {
            furnace.setRecipesUsed(Map.of()); // the experience it would pay out
        }
    }
}
