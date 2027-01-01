package net.krz.skriptts;

import java.util.List;

import net.krz.skriptts.Engine.Ctx;

import static net.krz.skriptts.Texts.*;
import static net.krz.skriptts.Values.*;

/** Values: the handlers of its node kinds, and what only they use. */
final class ValuesFeature extends Feature {
    ValuesFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.expression("player", (expr, ctx) -> ctx.player);
        on.expression("eventPlayer", (expr, ctx) -> ctx.eventPlayer != null ? ctx.eventPlayer : ctx.player);
        on.expression("argument", (expr, ctx) -> resolveArgument((int) num(expr.get("index")), ctx));
        on.expression("string", (expr, ctx) -> {
            // Codes and tags stay as written until something shows the text.
            return str(expr.get("value"));
        });
        on.expression("number", (expr, ctx) -> num(expr.get("value")));
        on.expression("boolean", (expr, ctx) -> Boolean.TRUE.equals(expr.get("value")));
        on.expression("item", (expr, ctx) -> writtenItemName(str(expr.get("name"))));
        on.expression("format", (expr, ctx) -> engine.renderText(expr, ctx));
        // orElse (feedback #9): the value when it has one, the
        // fallback when it has none — the value node evaluates
        // exactly once either way, and the fallback only when
        // needed. "None" is null or an empty multi-value (the
        // isSet contract); a set-but-empty text, 0 or false is
        // a value and stands (probed on Skript 2.17.1, whose
        // `x otherwise y` this mirrors).
        on.expression("otherwise", (expr, ctx) -> {
            Object value = evalExpr(node(expr.get("value")), ctx);
            if (value != null && !(value instanceof List<?> l && l.isEmpty())) {
                noteOtherwiseBranch(ctx, node(expr.get("value")));
                return value;
            }
            Object fallback = evalExpr(node(expr.get("fallback")), ctx);
            noteOtherwiseBranch(ctx, node(expr.get("fallback")));
            return fallback;
        });
    }

    /** Remember which branch an otherwise took, for the item/text check at function boundaries. */
    private static void noteOtherwiseBranch(Ctx ctx, java.util.Map<String, Object> branch) {
        String k = kind(branch);
        if (!"otherwise".equals(k)) ctx.otherwiseKind = k;
    }

    /**
     * The value of command argument {@code index} (1-based): the
     * value the argument matcher parsed for that declared
     * argument, or no value when the index is out of range or the
     * argument was an omitted optional.
     */
    private Object resolveArgument(int index, Ctx ctx) {
        if (index < 1 || index > ctx.argValues.size()) return null;
        return ctx.argValues.get(index - 1);
    }
}
