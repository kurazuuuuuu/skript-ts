package net.krz.skriptts;

import net.krz.skriptts.Engine.Store;

import org.bukkit.inventory.ItemStack;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static net.krz.skriptts.Engine.*;
import static net.krz.skriptts.Values.*;

/** Lists: the handlers of its node kinds, and what only they use. */
final class ListsFeature extends Feature {
    ListsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("listAdd", (stmt, ctx, cont) -> {
            // Append at the smallest unused positive integer
            // index (verified against the real Skript: a list
            // holding indices 2 and 3 gains the new entry at 1).
            // A list-valued addend contributes all its elements.
            Map<String, Object> listNode = node(stmt.get("list"));
            Store store = storeFor(listNode, ctx);
            String name = str(listNode.get("name"));
            Object value = evalExpr(node(stmt.get("value")), ctx);
            List<Object> elements = new ArrayList<>();
            spreadInto(elements, value);
            for (Object element : elements) {
                store.set(listBase(name) + "::" + nextListIndex(store, name), element);
            }
            cont.run();
        });
        on.statement("listRemove", (stmt, ctx, cont) -> {
            // Remove only the first matching entry per value,
            // in iteration order (verified against the real
            // Skript).
            Map<String, Object> listNode = node(stmt.get("list"));
            Store store = storeFor(listNode, ctx);
            String name = str(listNode.get("name"));
            Object value = evalExpr(node(stmt.get("value")), ctx);
            List<Object> targets = new ArrayList<>();
            spreadInto(targets, value);
            for (Object target : targets) {
                for (Map.Entry<Object, Object> entry : engine.listEntries(store, name)) {
                    if (valuesEqual(entry.getValue(), target)) {
                        store.set(listBase(name) + "::" + engine.indexSegment(entry.getKey()), null);
                        break;
                    }
                }
            }
            cont.run();
        });
        on.expression("variableList", (expr, ctx) -> listValue(engine.globalStore(), str(expr.get("name"))));
        on.expression("localVariableList", (expr, ctx) -> listValue(localStore(ctx), str(expr.get("name"))));
        on.expression("listSize", (expr, ctx) -> {
            Map<String, Object> listNode = node(expr.get("list"));
            if ("variableList".equals(kind(listNode)) || "localVariableList".equals(kind(listNode))) {
                return (double) engine.listEntries(storeFor(listNode, ctx), str(listNode.get("name"))).size();
            }
            // Any other list-valued expression (phase 28:
            // draggedSlots(), enchantments, lore, ...):
            // count its evaluated entries.
            Object value = evalExpr(listNode, ctx);
            if (value instanceof List<?> entries) return (double) entries.size();
            // One value has no size, only items have: their number (probed).
            ItemStack stack = Items.toItemStack(value);
            if (stack != null) return (double) stack.getAmount();
            if (kind(listNode).endsWith("ariable")) return null;
            return value == null ? 0.0 : 1.0;
        });
        on.expression("sortedList", (expr, ctx) -> {
            // Feedback C5, probed against the real Skript
            // 2.17.1: homogeneous lists only. The operand is
            // evaluated as a multi-value; an empty result has
            // no value. All numbers sort by double value
            // ascending, all texts sort case-insensitively
            // ascending (ROOT locale); both sorts are stable.
            // Anything else (mixed types, items, players, ...)
            // yields no value.
            Object value = evalExpr(node(expr.get("list")), ctx);
            List<Object> values = new ArrayList<>();
            spreadInto(values, value);
            if (values.isEmpty()) return null;
            if (values.stream().allMatch(v -> v instanceof Number)) {
                values.sort(Comparator.comparingDouble(v -> ((Number) v).doubleValue() + 0.0)); // -0 is no less than 0
                return values;
            }
            if (values.stream().allMatch(v -> v instanceof String)) {
                values.sort(Comparator.comparing(v -> ((String) v).toLowerCase(Locale.ROOT)));
                return values;
            }
            return null;
        });
    }

    /**
     * A whole list as a value: its entries' values in iteration
     * order, snapshotted; an empty (or unset) list has no value,
     * like any other missing value in Skript.
     */
    private Object listValue(Store store, String rawName) {
        List<Object> values = new ArrayList<>();
        for (Map.Entry<Object, Object> entry : engine.listEntries(store, rawName)) {
            values.add(entry.getValue());
        }
        return values.isEmpty() ? null : values;
    }

    /** The smallest positive integer not used as a numeric index of the list. */
    private int nextListIndex(Store store, String rawName) {
        String base = listBase(rawName);
        int i = store.firstFree(base, 1);
        while (store.isReserved(base + "::" + i)) i = store.firstFree(base, i + 1);
        return i;
    }
}
