package net.krz.skriptts;

import org.bukkit.Bukkit;
import org.bukkit.entity.ArmorStand;
import org.bukkit.entity.Player;
import org.bukkit.event.Cancellable;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.player.PlayerInteractAtEntityEvent;
import org.bukkit.event.player.PlayerInteractEntityEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.inventory.EquipmentSlot;
import org.bukkit.inventory.ItemStack;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static net.krz.skriptts.Items.*;

/** Block events: the handlers of its node kinds, the server events it fires, and what only they use. */
final class BlockEventsFeature extends Feature implements Listener {
    BlockEventsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.expression("clickedEntity", (expr, ctx) -> ctx.clickedEntity);
        on.expression("clickedHand", (expr, ctx) -> ctx.click == null ? null : ctx.click.hand());
    }

    // ------------------------------------------------------------------
    // Gameplay events (phase 14): Bukkit events -> engine events.
    // Each listener packs the event's values into the context; the
    // engine reads them back through its event-value expressions,
    // and cancellation / damage rewrites land on the live Bukkit
    // event, so the vanilla outcome follows the script.
    // ------------------------------------------------------------------

    @EventHandler
    public void onBlockBreak(BlockBreakEvent event) {
        Player player = event.getPlayer();
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventBlock = event.getBlock();
        // Skript's break event-item is the broken block in item
        // form, not the tool in hand (verified live against the
        // real Skript: digging grass while holding a sword still
        // reported the block, "grass block"). A block whose material
        // has no item form (a potted plant, a wall torch, fire, ...)
        // reports no event-item at all — blockItem never throws, so
        // the handlers (and cancelling the break) always run.
        ctx.eventItem = blockItem(event.getBlock().getType());
        ctx.cancellable = event;
        engine.fireEvent("blockBreak", ctx, false);
    }

    @EventHandler
    public void onBlockPlace(BlockPlaceEvent event) {
        Player player = event.getPlayer();
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventBlock = event.getBlockPlaced();
        ctx.eventItem = normalizeItem(event.getItemInHand());
        ctx.cancellable = event;
        engine.fireEvent("blockPlace", ctx, false);
    }

    @EventHandler
    public void onInteract(PlayerInteractEvent event) {
        String kind = switch (event.getAction()) {
            case LEFT_CLICK_BLOCK, LEFT_CLICK_AIR -> "leftClick";
            case RIGHT_CLICK_BLOCK, RIGHT_CLICK_AIR -> "rightClick";
            default -> null; // PHYSICAL (pressure plates and the like) is not a click
        };
        if (kind == null) return;
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.eventBlock = event.getClickedBlock();
        ctx.eventItem = normalizeItem(event.getItem());
        fireClick(kind, ctx, event, event.getHand());
    }

    @EventHandler
    public void onInteractEntity(PlayerInteractEntityEvent event) {
        // Newer versions of Paper (measured on 26.4.1) pass the event for
        // armor stands to this method as well; onInteractArmorStand runs it.
        if (event instanceof PlayerInteractAtEntityEvent && event.getRightClicked() instanceof ArmorStand) return;
        // Right-clicking an entity has no clicked block; the
        // target travels as the clicked-entity value instead.
        fireClick("rightClick", entityClick(event), event, event.getHand());
    }

    /**
     * An armor stand is clicked through an event of its own, which comes
     * once per hand and never counts as a repeat (probed against the real
     * Skript 2.17.1). For every other entity the event above follows this
     * one, and this one runs nothing.
     */
    @EventHandler
    public void onInteractArmorStand(PlayerInteractAtEntityEvent event) {
        if (!(event.getRightClicked() instanceof ArmorStand)) return;
        Engine.Ctx ctx = entityClick(event);
        ctx.cancellable = event;
        ctx.click = new Click(event.getHand(), true, true);
        engine.fireEvent("rightClick", ctx, false);
    }

    private static Engine.Ctx entityClick(PlayerInteractEntityEvent event) {
        Player player = event.getPlayer();
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventItem = normalizeItem(player.getInventory().getItem(event.getHand()));
        ctx.clickedEntity = event.getRightClicked();
        return ctx;
    }

    /**
     * The first event of a player's click, and the latest event of its tick
     * so far for each hand, and for each hand and thing it clicked.
     */
    private record ClickStart(int tick, Cancellable event, Map<List<Object>, Cancellable> latest) {
    }

    private final Map<UUID, ClickStart> clicks = new HashMap<>();

    /**
     * One click of a player arrives as up to four events of one tick: the
     * block, then the item, for each hand. As in the real Skript 2.17.1
     * (probed), the first runs the handlers, and the others only follow
     * its fate, so that cancelling it stops both hands. An event that is
     * cancelled before it gets here counts for nothing.
     */
    private void fireClick(String kind, Engine.Ctx ctx, Cancellable event, EquipmentSlot hand) {
        if (Engine.isCancelled(event)) return;
        UUID player = ctx.player.getUniqueId();
        int tick = Bukkit.getCurrentTick();
        ClickStart start = clicks.get(player);
        boolean first = start == null || start.tick() != tick;
        if (first) {
            start = new ClickStart(tick, event, new HashMap<>());
            clicks.put(player, start);
        } else if (Engine.isCancelled(start.event())) {
            event.setCancelled(true);
            return;
        }
        // A handler with a `hand` misses nothing that was clicked: the tick
        // may hold a left and a right click, or clicks on several blocks.
        // Only a repeat, and what a hand does after its click on something
        // (it uses its item in the air), belong to the click before them
        // and share its fate.
        List<Object> withHand = List.of(kind, hand);
        Object target = ctx.eventBlock != null ? ctx.eventBlock : ctx.clickedEntity;
        List<Object> clicked = target == null ? withHand : List.of(kind, hand, target);
        Cancellable before = start.latest().get(clicked);
        start.latest().put(withHand, event);
        start.latest().put(clicked, event);
        if (before != null && Engine.isCancelled(before)) {
            event.setCancelled(true);
            return;
        }
        boolean firstOfHand = before == null;
        ctx.click = new Click(hand, first, firstOfHand);
        ctx.cancellable = event;
        engine.fireEvent(kind, ctx, false);
    }

    @Override
    void playerQuits(Player player) {
        clicks.remove(player.getUniqueId());
    }
}
