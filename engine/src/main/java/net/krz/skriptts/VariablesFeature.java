package net.krz.skriptts;

import net.krz.skriptts.Engine.Store;

import java.util.List;
import java.util.Map;

import static net.krz.skriptts.Engine.*;
import static net.krz.skriptts.Values.*;

/** Variables: the handlers of its node kinds, and what only they use. */
final class VariablesFeature extends Feature {
    VariablesFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("setVar", (stmt, ctx, cont) -> {
            Map<String, Object> target = node(stmt.get("variable"));
            Object value = evalExpr(node(stmt.get("value")), ctx);
            if ("variableList".equals(kind(target)) || "localVariableList".equals(kind(target))) {
                // Whole-list assignment replaces the list
                // (verified against the real Skript): old
                // entries are cleared, the new values land at
                // indices 1..n in iteration order.
                engine.assignList(storeFor(target, ctx), str(target.get("name")), value);
            } else {
                // A multi-value result assigned to a scalar
                // yields no value (verified: a list-valued
                // function result set into a plain variable
                // reads back as <none>); a one-element list
                // unwraps to its element.
                storeFor(target, ctx).set(varKey(target, ctx), scalarValue(value));
            }
            cont.run();
        });
        on.statement("addVar", (stmt, ctx, cont) -> {
            Object v = evalExpr(node(stmt.get("value")), ctx);
            Map<String, Object> tsTarget = node(stmt.get("variable"));
            Store tsStore = storeFor(tsTarget, ctx);
            String tsKey = varKey(tsTarget, ctx);
            Object tsCur = tsStore.get(tsKey);
            // Phase 23: timespans ("add 1 hour to {_t}") go
            // through the probed arithmetic; a valueless
            // combination leaves the variable unchanged.
            // Dates route the same way (feedback C3): a
            // timespan shifts the stored date, anything else
            // is valueless and leaves it unchanged.
            if (v instanceof Timespan || tsCur instanceof Timespan || tsCur instanceof SkriptDate) {
                Object r = evalArith("+", tsCur, v);
                if (r != null) {
                    tsStore.set(tsKey, r);
                }
            } else if (v instanceof Number n) {
                Map<String, Object> target = node(stmt.get("variable"));
                if ("localVariable".equals(kind(target))) {
                    Store store = localStore(ctx);
                    String key = varKey(target, ctx);
                    Object cur = store.get(key);
                    store.set(key, (cur instanceof Number c ? c.doubleValue() : 0.0) + n.doubleValue());
                } else {
                    engine.variables.add(varKey(target, ctx), n.doubleValue());
                }
            }
            cont.run();
        });
        on.statement("removeVar", (stmt, ctx, cont) -> {
            Object v = evalExpr(node(stmt.get("value")), ctx);
            Map<String, Object> tsTarget = node(stmt.get("variable"));
            Store tsStore = storeFor(tsTarget, ctx);
            String tsKey = varKey(tsTarget, ctx);
            Object tsCur = tsStore.get(tsKey);
            // Phase 23: timespans ("remove 30 minutes from
            // {_t}") go through the probed arithmetic,
            // saturating at zero; a valueless combination
            // leaves the variable unchanged. Dates route the
            // same way (feedback C3), shifting backwards.
            if (v instanceof Timespan || tsCur instanceof Timespan || tsCur instanceof SkriptDate) {
                Object r = evalArith("-", tsCur, v);
                if (r != null) {
                    tsStore.set(tsKey, r);
                }
            } else if (v instanceof Number n) {
                Map<String, Object> target = node(stmt.get("variable"));
                if ("localVariable".equals(kind(target))) {
                    Store store = localStore(ctx);
                    String key = varKey(target, ctx);
                    Object cur = store.get(key);
                    store.set(key, (cur instanceof Number c ? c.doubleValue() : 0.0) - n.doubleValue());
                } else {
                    engine.variables.add(varKey(target, ctx), -n.doubleValue());
                }
            }
            cont.run();
        });
        on.statement("deleteVar", (stmt, ctx, cont) -> {
            Map<String, Object> target = node(stmt.get("target"));
            Store store = storeFor(target, ctx);
            if ("variableList".equals(kind(target)) || "localVariableList".equals(kind(target))) {
                // Delete the list's entries; the bare variable
                // of the same name is a different node and
                // stays (verified against the real Skript).
                store.removePrefix(listBase(str(target.get("name"))) + "::");
            } else {
                store.set(varKey(target, ctx), null);
            }
            cont.run();
        });
        // Presence (feedback T3 / C4), as probed against the
        // real Skript 2.17.1: the target HAS a value. The
        // engine's "no value" representation is null — how
        // valuesEqual treats a missing operand, how an unset
        // variable / local reads (the store returns null),
        // and what invokeFunction returns for a call with no
        // return (also null) — plus an empty multi-value: a
        // List with no elements (listValue and the other
        // list producers already normalize an empty result
        // to null, but an empty List is absence by the same
        // contract, never a present value). Everything else
        // is set, including a set-but-empty text "" (a real
        // String value, not null) and Boolean false / 0.
        on.condition("isSet", (cond, ctx) -> {
            Object v = evalExpr(node(cond.get("target")), ctx);
            return v != null && !(v instanceof List<?> l && l.isEmpty());
        });
        on.expression("variable", (expr, ctx) -> engine.variables.get(varKey(expr, ctx)));
        on.expression("localVariable", (expr, ctx) -> localStore(ctx).get(varKey(expr, ctx)));
    }
}
