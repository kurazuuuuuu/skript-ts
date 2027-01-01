package net.krz.skriptts;

import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.Tag;
import org.bukkit.block.Block;
import org.bukkit.block.BlockFace;
import org.bukkit.block.BlockState;
import org.bukkit.block.Campfire;
import org.bukkit.block.PistonMoveReaction;
import org.bukkit.block.data.Directional;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.entity.TNTPrimed;
import org.bukkit.event.Cancellable;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockBurnEvent;
import org.bukkit.event.block.BlockCookEvent;
import org.bukkit.event.block.BlockDispenseEvent;
import org.bukkit.event.block.BlockExplodeEvent;
import org.bukkit.event.block.BlockFertilizeEvent;
import org.bukkit.event.block.BlockFromToEvent;
import org.bukkit.event.block.BlockIgniteEvent;
import org.bukkit.event.block.BlockMultiPlaceEvent;
import org.bukkit.event.block.BlockPistonEvent;
import org.bukkit.event.block.BlockPistonExtendEvent;
import org.bukkit.event.block.BlockPistonRetractEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.block.CrafterCraftEvent;
import org.bukkit.event.entity.EntityChangeBlockEvent;
import org.bukkit.event.entity.EntityExplodeEvent;
import org.bukkit.event.player.PlayerBucketEmptyEvent;
import org.bukkit.event.player.PlayerBucketFillEvent;
import org.bukkit.event.world.StructureGrowEvent;

import static net.krz.skriptts.Items.*;
import static net.krz.skriptts.Values.*;

/**
 * Any change of a block as one event, block by block, with its cause; and
 * crafters and campfires that finish something. Engine-only: Skript has
 * no such events. {@link BlockChangesFeature} has the ones it has.
 */
final class BlockWatchFeature extends Feature implements Listener {
    /** The blocks of the last tree. */
    private List<BlockState> grown;

    BlockWatchFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.expression("changeCause", (expr, ctx) -> ctx.change == null ? null : ctx.change.cause);
        on.expression("changeSource", (expr, ctx) -> ctx.change == null ? null : ctx.change.source);
    }

    /** Whether a handler runs for the cause: the server reports many flows and fires that nobody asks about. */
    private boolean watches(String cause) {
        for (Map<String, Object> handler : engine.handlers("blockChange")) {
            if (!(handler.get("filter") instanceof Map<?, ?> filter)) return true;
            if (!(filter.get("causes") instanceof List<?> causes) || causes.contains(cause)) return true;
        }
        return false;
    }

    /** What the handlers do to one block, apart from the server event, which may be about many. */
    private static final class Verdict implements Cancellable {
        private boolean cancelled;

        @Override
        public boolean isCancelled() {
            return cancelled;
        }

        @Override
        public void setCancelled(boolean cancel) {
            cancelled = cancel;
        }
    }

    /** Who or what changes blocks, and why. */
    private record Culprit(String cause, Player player, Entity entity, Block source) {
        static Culprit player(String cause, Player player) {
            return new Culprit(cause, player, player, null);
        }

        static Culprit block(String cause, Block source) {
            return new Culprit(cause, null, null, source);
        }
    }

    /** Run the handlers for one block; whether it may change. */
    private boolean allows(Culprit by, Block block) {
        BlockChange change = new BlockChange();
        change.cause = by.cause();
        change.source = by.source();
        Verdict verdict = new Verdict();
        Engine.Ctx ctx = baseCtx(by.player());
        ctx.eventBlock = block;
        ctx.eventEntity = by.entity();
        ctx.change = change;
        ctx.cancellable = verdict;
        engine.fireEvent("blockChange", ctx, false);
        return !verdict.isCancelled();
    }

    /** One act on some blocks: it happens to all of them or not at all. */
    private void act(Cancellable event, Culprit by, Iterable<Block> blocks) {
        for (Block block : blocks) {
            if (allows(by, block)) continue;
            event.setCancelled(true);
            return;
        }
    }

    private void act(Cancellable event, Culprit by, Block block) {
        act(event, by, List.of(block));
    }

    // ------------------------------------------------------------------
    // Players
    // ------------------------------------------------------------------

    @EventHandler(ignoreCancelled = true)
    public void onBreak(BlockBreakEvent event) {
        if (watches("break")) act(event, Culprit.player("break", event.getPlayer()), event.getBlock());
    }

    @EventHandler(ignoreCancelled = true)
    public void onPlace(BlockPlaceEvent event) {
        if (!watches("place")) return;
        // A bed or a door is placed in two blocks.
        List<Block> blocks = event instanceof BlockMultiPlaceEvent many
                ? many.getReplacedBlockStates().stream().map(BlockState::getBlock).toList()
                : List.of(event.getBlock());
        act(event, Culprit.player("place", event.getPlayer()), blocks);
    }

    @EventHandler(ignoreCancelled = true)
    public void onBucketFill(PlayerBucketFillEvent event) {
        // Milking a cow fills the bucket: no block changes there.
        if (event.getItemStack().getType() == Material.MILK_BUCKET) return;
        if (watches("bucket")) act(event, Culprit.player("bucket", event.getPlayer()), event.getBlock());
    }

    @EventHandler(ignoreCancelled = true)
    public void onBucketEmpty(PlayerBucketEmptyEvent event) {
        if (watches("bucket")) act(event, Culprit.player("bucket", event.getPlayer()), event.getBlock());
    }

    // ------------------------------------------------------------------
    // Machines
    // ------------------------------------------------------------------

    @EventHandler(ignoreCancelled = true)
    public void onExtend(BlockPistonExtendEvent event) {
        if (!watches("piston")) return;
        Set<Block> blocks = moved(event, event.getBlocks());
        blocks.add(event.getBlock().getRelative(event.getDirection())); // where the head goes
        act(event, Culprit.block("piston", event.getBlock()), blocks);
    }

    @EventHandler(ignoreCancelled = true)
    public void onRetract(BlockPistonRetractEvent event) {
        if (!watches("piston")) return;
        Set<Block> blocks = moved(event, event.getBlocks());
        // Where the head was: the cell in front of the piston, by its
        // facing (the event's direction is where the pulled blocks go,
        // measured on the sandbox). It changes even when nothing is
        // pulled, so a retract with no blocks still announces it
        // (issue #304); with blocks pulled it is already among them.
        blocks.add(event.getBlock().getRelative(
                ((Directional) event.getBlock().getBlockData()).getFacing()));
        act(event, Culprit.block("piston", event.getBlock()), blocks);
    }

    /**
     * The blocks a piston moves, and the places it moves them to.
     * getDirection() is where the blocks go: outwards on an extend, and
     * back towards the piston on a retract (measured on the sandbox).
     */
    private static Set<Block> moved(BlockPistonEvent event, List<Block> blocks) {
        Set<Block> changed = new LinkedHashSet<>(blocks);
        for (Block block : blocks) {
            // A block the piston destroys (a flower, a torch, water) does
            // not move, so the cell beyond it does not change either.
            if (block.getPistonMoveReaction() != PistonMoveReaction.BREAK) {
                changed.add(block.getRelative(event.getDirection()));
            }
        }
        return changed;
    }

    @EventHandler(ignoreCancelled = true)
    public void onDispense(BlockDispenseEvent event) {
        if (!watches("dispenser") || !changesBlocks(event.getItem().getType())) return;
        Block dispenser = event.getBlock();
        // A dropper only drops what a dispenser would use.
        if (dispenser.getType() != Material.DISPENSER) return;
        BlockFace face = ((Directional) dispenser.getBlockData()).getFacing();
        act(event, Culprit.block("dispenser", dispenser), dispenser.getRelative(face));
    }

    /**
     * Whether a dispenser uses the item on the block in front of it, and does
     * not throw it. Bone meal is left out: what it does is growth.
     */
    private static boolean changesBlocks(Material item) {
        // A milk bucket is only thrown out; it uses nothing on the block in front.
        return item == Material.BUCKET
                || (item != Material.MILK_BUCKET && item.name().endsWith("_BUCKET"))
                || Tag.SHULKER_BOXES.isTagged(item)
                || switch (item) {
                    case FLINT_AND_STEEL, GLASS_BOTTLE, POTION, HONEYCOMB, SHEARS, CARVED_PUMPKIN,
                            WITHER_SKELETON_SKULL, GLOWSTONE -> true;
                    default -> false;
                };
    }

    // ------------------------------------------------------------------
    // Explosions, liquids, fire, growth: each block stands on its own
    // where the server lets it.
    // ------------------------------------------------------------------

    @EventHandler(ignoreCancelled = true)
    public void onExplode(EntityExplodeEvent event) {
        if (!watches("explosion")) return;
        Entity entity = event.getEntity();
        Player player = entity instanceof TNTPrimed tnt && tnt.getSource() instanceof Player lit ? lit : null;
        spare(event.blockList(), new Culprit("explosion", player, entity, null));
    }

    @EventHandler(ignoreCancelled = true)
    public void onExplode(BlockExplodeEvent event) {
        if (watches("explosion")) spare(event.blockList(), Culprit.block("explosion", event.getBlock()));
    }

    private void spare(List<Block> blocks, Culprit by) {
        Set<Block> spared = new HashSet<>();
        for (Block block : List.copyOf(blocks)) {
            if (!allows(by, block)) spared.add(block);
        }
        if (!spared.isEmpty()) blocks.removeIf(spared::contains);
    }

    @EventHandler(ignoreCancelled = true)
    public void onFlow(BlockFromToEvent event) {
        if (watches("flow")) act(event, Culprit.block("flow", event.getBlock()), event.getToBlock());
    }

    @EventHandler(ignoreCancelled = true)
    public void onIgnite(BlockIgniteEvent event) {
        if (!watches("fire")) return;
        act(event, new Culprit("fire", event.getPlayer(), event.getIgnitingEntity(), event.getIgnitingBlock()),
                event.getBlock());
    }

    @EventHandler(ignoreCancelled = true)
    public void onBurn(BlockBurnEvent event) {
        if (watches("fire")) act(event, Culprit.block("fire", event.getIgnitingBlock()), event.getBlock());
    }

    @EventHandler(ignoreCancelled = true)
    public void onGrow(StructureGrowEvent event) {
        if (!watches("growth")) return;
        grown = event.getBlocks();
        grow(event.getBlocks(), event.getPlayer(), event.getLocation());
    }

    @EventHandler(ignoreCancelled = true)
    public void onFertilize(BlockFertilizeEvent event) {
        if (!watches("growth")) return;
        // Bone meal on a sapling: the same blocks came as a tree just before.
        boolean seen = event.getBlocks() == grown;
        grown = null;
        if (!seen) grow(event.getBlocks(), event.getPlayer(), event.getBlock().getLocation());
    }

    private void grow(List<BlockState> blocks, Player player, Location from) {
        Culprit by = new Culprit("growth", player, player, from.getBlock());
        Set<Block> spared = new HashSet<>();
        for (BlockState state : List.copyOf(blocks)) {
            if (!allows(by, state.getBlock())) spared.add(state.getBlock());
        }
        if (!spared.isEmpty()) blocks.removeIf(state -> spared.contains(state.getBlock()));
    }

    @EventHandler(ignoreCancelled = true)
    public void onEntityChange(EntityChangeBlockEvent event) {
        boolean trampled = event.getBlock().getType() == Material.FARMLAND && event.getTo() == Material.DIRT;
        String cause = trampled ? "trample" : "entity";
        if (!watches(cause)) return;
        Entity entity = event.getEntity();
        act(event, new Culprit(cause, entity instanceof Player player ? player : null, entity, null), event.getBlock());
    }

    // ------------------------------------------------------------------
    // Crafters and campfires
    // ------------------------------------------------------------------

    @EventHandler
    public void onCrafterCraft(CrafterCraftEvent event) {
        finished("crafterCraft", event.getBlock(), event.getResult(), event);
    }

    @EventHandler
    public void onCook(BlockCookEvent event) {
        // Furnaces come here as well; they are onSmelt.
        if (event.getBlock().getState(false) instanceof Campfire) {
            finished("campfireCook", event.getBlock(), event.getResult(), event);
        }
    }

    private void finished(String kind, Block block, org.bukkit.inventory.ItemStack result, Cancellable event) {
        if (!engine.handles(kind)) return;
        Engine.Ctx ctx = baseCtx(null);
        ctx.eventBlock = block;
        ctx.eventItem = normalizeItem(result);
        ctx.cancellable = event;
        engine.fireEvent(kind, ctx, false);
    }
}
