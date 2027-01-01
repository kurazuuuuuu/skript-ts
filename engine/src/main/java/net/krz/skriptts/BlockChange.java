package net.krz.skriptts;

import java.util.List;
import org.bukkit.block.Block;
import org.bukkit.entity.Entity;
import org.bukkit.inventory.ItemStack;

/** The values of the events about changing blocks; the ones an event does not have are null. */
final class BlockChange {
    /** What a piston moves or an explosion destroys: the event's own list, so that removing a block spares it. */
    List<Block> blocks;
    /** Whether {@link #blocks} belongs to an explosion, not to a piston. */
    boolean explosion;
    /** Where a flow goes. */
    Block future;
    /** What a brewing stand makes. */
    List<ItemStack> results;
    /** The item frame or painting that breaks, and who or what breaks it. */
    Entity hanging;
    Entity remover;
    /** Why a block changes, and the block that comes from; the events of {@link BlockWatchFeature}. */
    String cause;
    Block source;
}
