package net.krz.skriptts;

import org.bukkit.inventory.ItemStack;

import static net.krz.skriptts.Items.*;
import static net.krz.skriptts.Values.*;

/** Smelting: the handlers of its node kinds, and what only they use. */
final class SmeltingFeature extends Feature {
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
}
