package net.krz.skriptts;

import org.bukkit.inventory.ItemStack;

import java.util.Map;

import static net.krz.skriptts.Items.*;
import static net.krz.skriptts.Values.*;

/** Item tags: the handlers of its node kinds, and what only they use. */
final class ItemTagsFeature extends Feature {
    ItemTagsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("setItemTag", (stmt, ctx, cont) -> {
            // Write a hidden tag into the PersistentData-
            // Container of the item a scalar variable holds
            // (feedback D, engine-only). Mirrors the
            // setItemName family above: the current value is
            // materialized (a bare type name becomes a stack)
            // and the rewritten stack is stored back; a
            // variable with no item value, an invalid key, or
            // a value that is not text / number / boolean
            // leaves the variable untouched.
            Map<String, Object> target = node(stmt.get("target"));
            ItemStack stack = toItemStack(evalExpr(target, ctx));
            if (stack != null) {
                Object value = evalExpr(node(stmt.get("value")), ctx);
                if (ItemTags.set(stack, str(stmt.get("key")), value)) {
                    storeFor(target, ctx).set(varKey(target, ctx), stack);
                }
            }
            cont.run();
        });
        on.condition("hasItemTag", (cond, ctx) -> {
            // Hidden item tags (feedback D, engine-only):
            // false for a missing tag, an item without meta,
            // and a non-item value.
            ItemStack stack = toItemStack(evalExpr(node(cond.get("item")), ctx));
            return stack != null && ItemTags.has(stack, str(cond.get("key")));
        });
        on.expression("itemTag", (expr, ctx) -> {
            // Hidden item tags (feedback D, engine-only): the
            // tag value from the item's PersistentData-
            // Container — text / number / boolean by the
            // stored PDC type — or no value when the tag is
            // missing, the item has no meta, or the value is
            // not an item. toItemStack materializes a bare
            // type name (a fresh, untagged stack) and clones
            // a real stack, PDC included.
            ItemStack stack = toItemStack(evalExpr(node(expr.get("item")), ctx));
            return stack == null ? null : ItemTags.get(stack, str(expr.get("key")));
        });
    }
}
