package net.krz.skriptts;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.Tag;
import org.bukkit.block.Block;
import org.bukkit.entity.Entity;
import org.bukkit.entity.ItemFrame;
import org.bukkit.entity.Painting;
import org.bukkit.entity.Player;
import org.bukkit.event.Cancellable;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.block.Action;
import org.bukkit.event.block.BlockBurnEvent;
import org.bukkit.event.block.BlockFromToEvent;
import org.bukkit.event.block.BlockIgniteEvent;
import org.bukkit.event.block.BlockPistonExtendEvent;
import org.bukkit.event.block.BlockPistonRetractEvent;
import org.bukkit.event.entity.EntityChangeBlockEvent;
import org.bukkit.event.entity.EntityExplodeEvent;
import org.bukkit.event.hanging.HangingBreakByEntityEvent;
import org.bukkit.event.hanging.HangingBreakEvent;
import org.bukkit.event.hanging.HangingPlaceEvent;
import org.bukkit.event.inventory.BrewEvent;
import org.bukkit.event.player.PlayerBucketEmptyEvent;
import org.bukkit.event.player.PlayerBucketFillEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.inventory.ItemStack;

import static net.krz.skriptts.Values.*;

/**
 * Changes of the world by buckets, pistons, explosions, liquids, fire,
 * feet and brewing stands, and item frames and paintings that break: the
 * handlers of their node kinds and the server events they fire. The
 * values of every event were probed against the real Skript 2.17.1
 * (docs/reference/block-changes.md).
 */
final class BlockChangesFeature extends Feature implements Listener {
    /** The program that {@link #used} was read from. */
    private List<Map<String, Object>> program;
    private final Set<String> used = new HashSet<>();

    BlockChangesFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.expression("movedBlocks", (expr, ctx) ->
                ctx.change == null || ctx.change.explosion ? null : snapshot(ctx.change.blocks));
        on.expression("explodedBlocks", (expr, ctx) ->
                ctx.change == null || !ctx.change.explosion ? null : snapshot(ctx.change.blocks));
        on.expression("brewingResults", (expr, ctx) -> ctx.change == null ? null : snapshot(ctx.change.results));
        on.expression("futureBlock", (expr, ctx) -> ctx.change == null ? null : ctx.change.future);
        on.expression("hangingEntity", (expr, ctx) -> ctx.change == null ? null : ctx.change.hanging);
        on.expression("hangingRemover", (expr, ctx) -> ctx.change == null ? null : ctx.change.remover);
        on.statement("spareBlock", (stmt, ctx, cont) -> {
            if (ctx.change != null && ctx.change.explosion) {
                // One block or a list of them; a location is not a block to Skript (probed).
                List<Object> spared = new ArrayList<>();
                spreadInto(spared, evalExpr(node(stmt.get("block")), ctx));
                ctx.change.blocks.removeIf(new HashSet<>(spared)::contains);
            }
            cont.run();
        });
    }

    private static List<Object> snapshot(List<?> values) {
        return values == null ? null : new ArrayList<>(values);
    }

    /**
     * Whether the program has a handler for the event. Liquids flow and
     * fire spreads in every loaded chunk; a program that does not ask for
     * them pays for a look into this set.
     */
    private boolean uses(String event) {
        List<Map<String, Object>> current = engine.topLevels();
        if (current != program) {
            program = current;
            used.clear();
            for (Map<String, Object> top : current) {
                if ("event".equals(kind(top))) used.add(str(top.get("event")));
            }
        }
        return used.contains(event);
    }

    private void fire(String event, Player player, Block block, BlockChange change, Cancellable cancellable) {
        engine.fireEvent(event, ctx(player, block, change, cancellable), false);
    }

    private static Engine.Ctx ctx(Player player, Block block, BlockChange change, Cancellable cancellable) {
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventBlock = block;
        ctx.change = change;
        ctx.cancellable = cancellable;
        return ctx;
    }

    // ------------------------------------------------------------------
    // Buckets, item frames and paintings. For Skript they are breaking
    // and placing, too: its `on break` and `on place` run for them, and
    // so do the engine's.
    // ------------------------------------------------------------------

    @EventHandler
    public void onBucketFill(PlayerBucketFillEvent event) {
        Engine.Ctx ctx = ctx(event.getPlayer(), event.getBlock(), null, event);
        Material type = event.getBlock().getType();
        // Milking a cow comes here as well, with the air it stands in and an item of air.
        ctx.eventItem = type.isItem() ? new ItemStack(type) : null;
        ctx.eventEntity = event.getPlayer();
        engine.fireEvents(ctx, "bucketFill", "blockBreak");
    }

    @EventHandler
    public void onBucketEmpty(PlayerBucketEmptyEvent event) {
        // Beside the clicked face, also where the liquid goes into the
        // clicked block itself (a cauldron, a slab): as in Skript.
        Block beside = event.getBlockClicked().getRelative(event.getBlockFace());
        Block poured = ofType(beside, event.getBucket() == Material.LAVA_BUCKET ? Material.LAVA : Material.WATER);
        Engine.Ctx ctx = ctx(event.getPlayer(), poured, null, event);
        ctx.eventEntity = event.getPlayer();
        engine.fireEvents(ctx, "bucketEmpty", "blockPlace");
    }

    @EventHandler
    public void onHangingBreak(HangingBreakEvent event) {
        BlockChange change = new BlockChange();
        change.hanging = event.getEntity();
        change.remover = event instanceof HangingBreakByEntityEvent by ? by.getRemover() : null;
        Player player = change.remover instanceof Player p ? p : null;
        Engine.Ctx ctx = ctx(player, null, change, event);
        ctx.eventEntity = change.remover;
        // The knot of a lead is a hanging entity as well.
        if (change.hanging instanceof ItemFrame || change.hanging instanceof Painting) {
            engine.fireEvents(ctx, "hangingBreak", "blockBreak");
        } else {
            engine.fireEvents(ctx, "blockBreak");
        }
    }

    @EventHandler
    public void onHangingPlace(HangingPlaceEvent event) {
        BlockChange change = new BlockChange();
        change.hanging = event.getEntity();
        Engine.Ctx ctx = ctx(event.getPlayer(), null, change, event);
        ctx.eventEntity = event.getPlayer();
        engine.fireEvents(ctx, "blockPlace");
    }

    /** The block as it will be: Skript's event-block of an emptied bucket is the liquid already. */
    private static Block ofType(Block block, Material type) {
        return (Block) Proxy.newProxyInstance(Block.class.getClassLoader(), new Class<?>[] {Block.class},
                (self, method, args) -> switch (method.getName()) {
                    case "getType" -> type;
                    case "getBlockData" -> type.createBlockData();
                    case "isLiquid" -> true;
                    case "equals" -> args[0] == self || block.equals(args[0]);
                    case "isEmpty", "isSolid" -> false;
                    default -> {
                        try {
                            yield method.invoke(block, args);
                        } catch (InvocationTargetException e) {
                            throw e.getCause();
                        }
                    }
                });
    }

    // ------------------------------------------------------------------
    // Pistons and explosions
    // ------------------------------------------------------------------

    @EventHandler
    public void onPistonExtend(BlockPistonExtendEvent event) {
        if (uses("pistonExtend")) fire("pistonExtend", null, event.getBlock(), moving(event.getBlocks()), event);
    }

    @EventHandler
    public void onPistonRetract(BlockPistonRetractEvent event) {
        if (uses("pistonRetract")) fire("pistonRetract", null, event.getBlock(), moving(event.getBlocks()), event);
    }

    private static BlockChange moving(List<Block> blocks) {
        BlockChange change = new BlockChange();
        change.blocks = blocks;
        return change;
    }

    /** Skript's `on explode` is about entities only: beds and respawn anchors explode without it. */
    @EventHandler
    public void onExplode(EntityExplodeEvent event) {
        if (!uses("explode")) return;
        BlockChange change = new BlockChange();
        change.blocks = event.blockList();
        change.explosion = true;
        Engine.Ctx ctx = ctx(null, null, change, event);
        ctx.eventEntity = event.getEntity();
        ctx.eventLocation = event.getLocation();
        engine.fireEvent("explode", ctx, false);
    }

    // ------------------------------------------------------------------
    // Liquids and fire
    // ------------------------------------------------------------------

    @EventHandler
    public void onFlow(BlockFromToEvent event) {
        if (!uses("blockFlow")) return;
        BlockChange change = new BlockChange();
        change.future = event.getToBlock();
        fire("blockFlow", null, event.getBlock(), change, event);
    }

    @EventHandler
    public void onIgnite(BlockIgniteEvent event) {
        if (uses("blockIgnite")) fire("blockIgnite", event.getPlayer(), event.getBlock(), null, event);
    }

    @EventHandler
    public void onBurn(BlockBurnEvent event) {
        if (uses("blockBurn")) fire("blockBurn", null, event.getBlock(), null, event);
    }

    // ------------------------------------------------------------------
    // Feet, endermen, falling sand; brewing stands
    // ------------------------------------------------------------------

    @EventHandler
    public void onStep(PlayerInteractEvent event) {
        if (event.getAction() != Action.PHYSICAL || event.getClickedBlock() == null) return;
        Material type = event.getClickedBlock().getType();
        String kind = Tag.PRESSURE_PLATES.isTagged(type) ? "pressurePlate" : type == Material.TRIPWIRE ? "tripwire" : null;
        if (kind != null) fire(kind, event.getPlayer(), event.getClickedBlock(), null, event);
    }

    @EventHandler
    public void onEntityChangeBlock(EntityChangeBlockEvent event) {
        if (!uses("entityChangeBlock")) return;
        Entity entity = event.getEntity();
        Engine.Ctx ctx = ctx(entity instanceof Player player ? player : null, event.getBlock(), null, event);
        ctx.eventEntity = entity;
        engine.fireEvent("entityChangeBlock", ctx, false);
    }

    @EventHandler
    public void onBrew(BrewEvent event) {
        if (!uses("brew")) return;
        BlockChange change = new BlockChange();
        change.results = event.getResults();
        fire("brew", null, event.getBlock(), change, event);
    }
}
