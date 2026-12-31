package net.krz.skriptts;

import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.inventory.FurnaceSmeltEvent;
import org.bukkit.inventory.ItemStack;

import static net.krz.skriptts.Items.*;
import static net.krz.skriptts.Values.*;

/** Smelting: the handlers of its node kinds, the server events it fires, and what only they use. */
final class SmeltingFeature extends Feature implements Listener {
    SmeltingFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("setSmeltedItem", (stmt, ctx, cont) -> {
            // The smelted item is settable in Skript (probed:
            // `set the smelted item to gold ingot` changed the
            // furnace's result slot); the write lands on the
            // live FurnaceSmeltEvent, so smeltedItem() reads in
            // the same handler see it.
            Object v = evalExpr(node(stmt.get("item")), ctx);
            ItemStack stack = toItemStack(v);
            if (ctx.smeltEvent != null && stack != null) {
                ctx.smeltEvent.setResult(stack);
            }
            cont.run();
        });
        on.expression("smeltedItem", (expr, ctx) -> ctx.smeltEvent == null ? null : ctx.smeltEvent.getResult());
    }

    @EventHandler
    public void onSmelt(FurnaceSmeltEvent event) {
        // No player in a smelt event (the original rejects
        // `player` there at parse time). The generic event-item
        // is the furnace block in item form, as in the original;
        // the filter's "of" slot matches the SOURCE stack, and
        // the result rides the live event (smeltedItem /
        // setSmeltedItem).
        Engine.Ctx ctx = new Engine.Ctx();
        ctx.eventBlock = event.getBlock();
        ctx.eventItem = new ItemStack(event.getBlock().getType());
        ctx.smeltSource = normalizeItem(event.getSource() == null ? null : event.getSource().clone());
        ctx.smeltEvent = event;
        ctx.cancellable = event;
        engine.fireEvent("smelt", ctx, false);
    }
}
