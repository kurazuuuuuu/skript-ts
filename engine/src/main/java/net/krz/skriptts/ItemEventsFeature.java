package net.krz.skriptts;

import org.bukkit.entity.Item;

import static net.krz.skriptts.Values.*;

/** Item events: the handlers of its node kinds, and what only they use. */
final class ItemEventsFeature extends Feature {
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
}
