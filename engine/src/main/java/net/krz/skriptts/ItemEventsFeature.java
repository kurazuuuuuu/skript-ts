package net.krz.skriptts;

import org.bukkit.entity.Item;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityDropItemEvent;
import org.bukkit.event.entity.EntityPickupItemEvent;
import org.bukkit.event.player.PlayerDropItemEvent;

import static net.krz.skriptts.Values.*;

/** Item events: the handlers of its node kinds, the server events it fires, and what only they use. */
final class ItemEventsFeature extends Feature implements Listener {
    ItemEventsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.expression("droppedItemEntity", (expr, ctx) -> ctx.droppedItem);
        on.expression("itemOfEntity", (expr, ctx) -> {
            Object target = evalExpr(node(expr.get("target")), ctx);
            return target instanceof Item itemEntity ? itemEntity.getItemStack() : null;
        });
    }

    // ------------------------------------------------------------------
    // Pickup and drop (phase 16): the player forms, matching
    // Skript's bare headers, and the entity forms (phase 22).
    // ------------------------------------------------------------------

    @EventHandler
    public void onPickup(EntityPickupItemEvent event) {
        // Generalized in phase 22: the explicit entity form
        // fires for EVERY picker — mobs and players alike
        // (verified live against the original: a player picking
        // up wheat fired both forms; a zombie fired only the
        // entity form). The bare form stays player-only. The
        // picker travels as the event-entity value; the player
        // values are set when the picker is a player (the
        // original reads player as no value for a mob picker).
        org.bukkit.entity.LivingEntity entity = event.getEntity();
        Engine.Ctx ctx = entity instanceof Player player ? baseCtx(player) : new Engine.Ctx();
        ctx.eventEntity = entity;
        ctx.eventItem = event.getItem().getItemStack();
        ctx.cancellable = event;
        // Two events for Skript, too: a cancel in the bare form keeps
        // every handler of the entity form from running (probed).
        if (entity instanceof Player) engine.fireEvent("pickup", ctx, false);
        engine.fireEvent("entityPickup", ctx, false);
    }

    @EventHandler
    public void onDrop(PlayerDropItemEvent event) {
        Player player = event.getPlayer();
        Engine.Ctx ctx = baseCtx(player);
        ctx.droppedItem = event.getItemDrop();
        ctx.eventItem = event.getItemDrop().getItemStack();
        ctx.cancellable = event;
        engine.fireEvent("drop", ctx, false);
    }

    @EventHandler
    public void onEntityDrop(EntityDropItemEvent event) {
        // The entity drop form (phase 22): a NON-player entity
        // drops an item — a chicken laying an egg is the
        // canonical case. Player drops never reach this event
        // (they are PlayerDropItemEvent, the bare form above),
        // matching the original, where the entity form stays
        // silent for a player's toss (verified live). The
        // dropper is the event-entity; the dropped Item entity
        // itself travels as the dropped-item value, and its
        // stack as the event-item.
        Engine.Ctx ctx = new Engine.Ctx();
        ctx.eventEntity = event.getEntity();
        ctx.droppedItem = event.getItemDrop();
        ctx.eventItem = event.getItemDrop().getItemStack();
        ctx.cancellable = event;
        engine.fireEvent("entityDrop", ctx, false);
    }
}
