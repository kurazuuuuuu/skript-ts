package net.krz.skriptts;

import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.player.PlayerInteractEntityEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.inventory.EquipmentSlot;
import org.bukkit.inventory.ItemStack;

import static net.krz.skriptts.Items.*;

/** Block events: the handlers of its node kinds, the server events it fires, and what only they use. */
final class BlockEventsFeature extends Feature implements Listener {
    BlockEventsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.expression("clickedEntity", (expr, ctx) -> ctx.clickedEntity);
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
        // reported the block, "grass block").
        ctx.eventItem = new ItemStack(event.getBlock().getType());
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
        // The event fires once per hand; only the main hand counts,
        // or every click would run its handlers twice.
        if (event.getHand() != EquipmentSlot.HAND) return;
        String kind = switch (event.getAction()) {
            case LEFT_CLICK_BLOCK, LEFT_CLICK_AIR -> "leftClick";
            case RIGHT_CLICK_BLOCK, RIGHT_CLICK_AIR -> "rightClick";
            default -> null; // PHYSICAL (pressure plates and the like) is not a click
        };
        if (kind == null) return;
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.eventBlock = event.getClickedBlock();
        ctx.eventItem = normalizeItem(event.getItem());
        ctx.cancellable = event;
        engine.fireEvent(kind, ctx, false);
    }

    @EventHandler
    public void onInteractEntity(PlayerInteractEntityEvent event) {
        // Right-clicking an entity has no clicked block; the
        // target travels as the clicked-entity value instead. The
        // event fires once per hand like the block interact
        // event, and only the main hand counts. (The "at entity"
        // variant for armor stands is a subclass and lands here
        // too.)
        if (event.getHand() != EquipmentSlot.HAND) return;
        Player player = event.getPlayer();
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventItem = normalizeItem(player.getInventory().getItemInMainHand());
        ctx.clickedEntity = event.getRightClicked();
        ctx.cancellable = event;
        engine.fireEvent("rightClick", ctx, false);
    }
}
