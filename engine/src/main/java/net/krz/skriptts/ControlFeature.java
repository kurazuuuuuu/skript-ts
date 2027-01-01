package net.krz.skriptts;

import net.krz.skriptts.Engine.Ctx;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.entity.Player;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.ItemStack;

import java.util.AbstractMap;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;
import java.util.stream.IntStream;

import static net.krz.skriptts.Items.*;
import static net.krz.skriptts.Values.*;

/** Control: the handlers of its node kinds, and what only they use. */
final class ControlFeature extends Feature {
    ControlFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("stop", (stmt, ctx, cont) -> {
            // Skript's `stop`: end this trigger (in a function,
            // the call completes with no value).
            ctx.frame.returned = true;
        });
        on.statement("if", (stmt, ctx, cont) -> {
            if (evalCond(node(stmt.get("cond")), ctx)) {
                engine.execRange(list(stmt.get("then")), 0, ctx, cont);
            } else if (stmt.get("else") != null) {
                engine.execRange(list(stmt.get("else")), 0, ctx, cont);
            } else {
                cont.run();
            }
        });
        on.statement("loopPlayers", (stmt, ctx, cont) -> {
            // Snapshot: bodies may change the online set (kicks, quits).
            loopPlayersStep(stmt, new ArrayList<>(Bukkit.getOnlinePlayers()), 0, ctx, cont);
        });
        on.statement("loopList", (stmt, ctx, cont) -> {
            // Snapshot the entries: bodies may change the list
            // while it is being visited.
            Map<String, Object> listNode = node(stmt.get("list"));
            if ("itemsIn".equals(kind(listNode))) {
                loopListStep(stmt, slots(asInventory(evalExpr(node(listNode.get("inventory")), ctx))), ctx, cont);
            } else if ("variableList".equals(kind(listNode)) || "localVariableList".equals(kind(listNode))) {
                loopListStep(stmt, engine.listEntries(storeFor(listNode, ctx), str(listNode.get("name"))).iterator(), ctx, cont);
            } else {
                // Any other list-valued expression (phase 28:
                // draggedSlots()): evaluate it once and visit
                // the values with 1-based indices.
                Object value = evalExpr(listNode, ctx);
                List<Map.Entry<Object, Object>> entries = new ArrayList<>();
                if (value instanceof List<?> values) {
                    for (int i = 0; i < values.size(); i++) {
                        entries.add(new AbstractMap.SimpleEntry<>((double) (i + 1), values.get(i)));
                    }
                }
                loopListStep(stmt, entries.iterator(), ctx, cont);
            }
        });
        on.statement("loopTimes", (stmt, ctx, cont) -> {
            Object count = evalExpr(node(stmt.get("count")), ctx);
            loopTimesStep(stmt, count instanceof Number n ? n.doubleValue() : 0, 1, ctx, cont);
        });
        on.statement("loopRange", (stmt, ctx, cont) -> {
            Object from = evalExpr(node(stmt.get("from")), ctx);
            Object to = evalExpr(node(stmt.get("to")), ctx);
            double f = from instanceof Number n ? n.doubleValue() : 0;
            double t = to instanceof Number n ? n.doubleValue() : 0;
            loopRangeStep(stmt, f, t, f <= t ? 1 : -1, ctx, cont);
        });
        on.statement("while", (stmt, ctx, cont) -> whileStep(stmt, ctx, cont));
        on.statement("wait", (stmt, ctx, cont) ->
            // Handled in execRange, which owns scheduling; a
            // wait reaching here is simply complete.
            cont.run());
        on.statement("waitFor", (stmt, ctx, cont) ->
            // Handled in execRange too, like "wait".
            cont.run());
        on.expression("loopPlayer", (expr, ctx) -> ctx.loopPlayer);
        on.expression("loopValue", (expr, ctx) ->
                ctx.loopValue instanceof Supplier<?> slot ? slot.get() : ctx.loopValue);
        on.expression("loopIndex", (expr, ctx) -> ctx.loopIndex);
    }

    // ------------------------------------------------------------------
    // Loop drivers (continuation-based, like execRange — and, like
    // it, trampolined: iterations that complete synchronously are
    // driven by the while loop in each driver, so the stack depth
    // depends on loop *nesting*, never on the iteration count;
    // feedback G1, where loopTimes around 2000 overflowed the
    // stack. An iteration that suspends at a wait lets the driver
    // return, and the iteration's completion continuation
    // re-enters the driver at the next iteration on the shallow
    // scheduler stack. A return/stop in a body never fires the
    // completion continuation, so the driver returns without
    // running cont and the whole trigger unwinds.)
    // ------------------------------------------------------------------

    private void loopPlayersStep(Map<String, Object> stmt, List<Player> players, int idx, Ctx ctx, Runnable cont) {
        int i = idx;
        while (i < players.size()) {
            Player p = players.get(i);
            Ctx inner = ctx.copy();
            inner.loopPlayer = p;
            inner.loopValue = p;
            final int next = i + 1;
            final boolean[] invoked = { false };
            final boolean[] inCall = { true };
            engine.execRange(list(stmt.get("body")), 0, inner, () -> {
                if (invoked[0]) return;
                invoked[0] = true;
                if (inCall[0]) return;
                loopPlayersStep(stmt, players, next, ctx, cont);
            });
            inCall[0] = false;
            if (!invoked[0]) return;
            i = next;
        }
        cont.run();
    }

    private void loopListStep(Map<String, Object> stmt, Iterator<Map.Entry<Object, Object>> entries, Ctx ctx, Runnable cont) {
        while (entries.hasNext()) {
            Map.Entry<Object, Object> entry = entries.next();
            Ctx inner = ctx.copy();
            inner.loopValue = entry.getValue();
            inner.loopIndex = entry.getKey();
            final boolean[] invoked = { false };
            final boolean[] inCall = { true };
            engine.execRange(list(stmt.get("body")), 0, inner, () -> {
                if (invoked[0]) return;
                invoked[0] = true;
                if (inCall[0]) return;
                loopListStep(stmt, entries, ctx, cont);
            });
            inCall[0] = false;
            if (!invoked[0]) return;
        }
        cont.run();
    }

    /**
     * The slots of an inventory that hold something, for a loop. Skript looks at each slot when its turn comes,
     * and loop-value stays the slot (both probed): a change made by the body shows in what is read after it.
     */
    private static Iterator<Map.Entry<Object, Object>> slots(Inventory inv) {
        return IntStream.range(0, inv == null ? 0 : inv.getSize())
                .filter(slot -> normalizeItem(inv.getItem(slot)) != null)
                .<Map.Entry<Object, Object>>mapToObj(slot ->
                        new AbstractMap.SimpleEntry<>(null, (Supplier<Object>) () -> slotItem(inv, slot)))
                .iterator();
    }

    private static ItemStack slotItem(Inventory inv, int slot) {
        ItemStack stack = inv.getItem(slot);
        return stack == null ? new ItemStack(Material.AIR, 0) : stack.clone();
    }

    private void loopTimesStep(Map<String, Object> stmt, double count, long value, Ctx ctx, Runnable cont) {
        long v = value;
        while (v <= count) {
            Ctx inner = ctx.copy();
            inner.loopValue = (double) v;
            final long next = v + 1;
            final boolean[] invoked = { false };
            final boolean[] inCall = { true };
            engine.execRange(list(stmt.get("body")), 0, inner, () -> {
                if (invoked[0]) return;
                invoked[0] = true;
                if (inCall[0]) return;
                loopTimesStep(stmt, count, next, ctx, cont);
            });
            inCall[0] = false;
            if (!invoked[0]) return;
            v = next;
        }
        cont.run();
    }

    private void loopRangeStep(Map<String, Object> stmt, double value, double to, double step, Ctx ctx, Runnable cont) {
        double v = value;
        while (step > 0 ? v <= to : v >= to) {
            Ctx inner = ctx.copy();
            inner.loopValue = v;
            final double next = v + step;
            final boolean[] invoked = { false };
            final boolean[] inCall = { true };
            engine.execRange(list(stmt.get("body")), 0, inner, () -> {
                if (invoked[0]) return;
                invoked[0] = true;
                if (inCall[0]) return;
                loopRangeStep(stmt, next, to, step, ctx, cont);
            });
            inCall[0] = false;
            if (!invoked[0]) return;
            v = next;
        }
        cont.run();
    }

    private void whileStep(Map<String, Object> stmt, Ctx ctx, Runnable cont) {
        while (evalCond(node(stmt.get("cond")), ctx)) {
            final boolean[] invoked = { false };
            final boolean[] inCall = { true };
            engine.execRange(list(stmt.get("body")), 0, ctx, () -> {
                if (invoked[0]) return;
                invoked[0] = true;
                if (inCall[0]) return;
                whileStep(stmt, ctx, cont);
            });
            inCall[0] = false;
            if (!invoked[0]) return;
        }
        cont.run();
    }
}
