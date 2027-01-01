package net.krz.skriptts;

import static net.krz.skriptts.Items.toItemStack;
import static net.krz.skriptts.Values.*;

import org.bukkit.block.Block;
import org.bukkit.entity.Entity;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.ItemStack;

/** Event values: the handlers of its node kinds, and what only they use. */
final class EventValuesFeature extends Feature {
    EventValuesFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("cancelEvent", (stmt, ctx, cont) -> {
            // Writes through to the Bukkit event the plugin
            // listener is currently dispatching; the vanilla
            // outcome (block stays, damage skipped) follows
            // from the event's cancelled flag.
            if (ctx.cancellable != null) ctx.cancellable.setCancelled(true);
            cont.run();
        });
        on.statement("uncancelEvent", (stmt, ctx, cont) -> {
            if (ctx.cancellable != null) ctx.cancellable.setCancelled(false);
            cont.run();
        });
        // The live cancellation state of the event being
        // handled; no cancellable event (a non-cancellable
        // event, a command, a function) reads false — the
        // same value Skript's `event is cancelled` gives
        // there (it parses even inside on respawn).
        on.condition("eventCancelled", (cond, ctx) -> ctx.cancellable != null && ctx.cancellable.isCancelled());
        on.expression("eventBlock", (expr, ctx) -> ctx.eventBlock);
        on.expression("eventItem", (expr, ctx) -> ctx.eventItem);
        // Generalized event values (phase 22). The hooked
        // entity shares the event-entity slot: in the
        // original both names denote the caught entity of
        // an entity-hooked event (verified live).
        on.expression("eventEntity", (expr, ctx) -> ctx.eventEntity);
        on.expression("eventLocation", (expr, ctx) -> ctx.eventLocation);
        on.expression("typeOf", (expr, ctx) -> {
            Object target = evalExpr(node(expr.get("target")), ctx);
            // Only these have a type in Skript (probed). An item written by
            // its name, and a type itself, are texts here.
            if (target instanceof String) target = toItemStack(target);
            return target instanceof Block
                            || target instanceof ItemStack
                            || target instanceof Inventory
                            || target instanceof Entity
                    ? typeNameOf(target)
                    : null;
        });
    }
}
