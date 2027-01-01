package net.krz.skriptts;

import java.util.Map;

import static net.krz.skriptts.Values.*;

/** Tables: the handlers of its node kinds, and what only they use. */
final class TablesFeature extends Feature {
    TablesFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        // One lookup in a build-time table (feedback #8): the
        // key evaluates once and normalizes by indexSegment —
        // the variable-index rules (case-insensitive, numbers
        // and numeric texts unified) — into the map allocated
        // once from the definition at load. A miss yields no
        // value, or the fallback when one is written.
        on.expression("tableGet", (expr, ctx) -> {
            Object key = evalExpr(node(expr.get("key")), ctx);
            String tableName = str(expr.get("name"));
            Map<String, Object> table = tableName == null ? null
                    : engine.tables.get(tableName.toLowerCase(java.util.Locale.ROOT));
            Object value = table == null ? null : table.get(engine.indexSegment(key));
            if (value != null) return value;
            Object fallback = expr.get("fallback");
            return fallback == null ? null : evalExpr(node(fallback), ctx);
        });
    }
}
