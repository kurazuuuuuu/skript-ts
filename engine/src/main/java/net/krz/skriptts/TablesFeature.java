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
        // key evaluates once into the map allocated once from
        // the definition at load. A literal key takes the
        // entry's canonical form, as the bare index the emitter
        // writes for it does under Skript; a runtime key is
        // used verbatim apart from case (probed on 2.17.1: "05"
        // from a variable misses the 5 entry, where a literal
        // "05" hits it). A miss yields no value, or the
        // fallback when one is written.
        on.expression("tableGet", (expr, ctx) -> {
            Map<String, Object> keyNode = node(expr.get("key"));
            Object key = evalExpr(keyNode, ctx);
            String tableName = str(expr.get("name"));
            Map<String, Object> table = tableName == null ? null
                    : engine.tables.get(tableName.toLowerCase(java.util.Locale.ROOT));
            String keyKind = str(keyNode.get("kind"));
            String segment = "string".equals(keyKind) || "number".equals(keyKind)
                    ? Engine.tableLiteralSegment(key)
                    : engine.tableRuntimeSegment(key);
            Object value = table == null ? null : table.get(segment);
            if (value != null) return value;
            Object fallback = expr.get("fallback");
            return fallback == null ? null : evalExpr(node(fallback), ctx);
        });
    }
}
