package net.krz.skriptts;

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
            // String literals are color-parsed, as in Skript:
            // a literal's & codes and named tags become real
            // formatting when the literal is written (2.17
            // parses literals into components). Values that
            // arrive at runtime (chat text, computed strings)
            // are NOT parsed — only literals are.
            String v = str(expr.get("value"));
            return v == null ? null : colorize(v);
        });
        on.expression("number", (expr, ctx) -> num(expr.get("value")));
        on.expression("boolean", (expr, ctx) -> Boolean.TRUE.equals(expr.get("value")));
        on.expression("item", (expr, ctx) -> str(expr.get("name")));
        on.expression("format", (expr, ctx) -> engine.renderParts(list(expr.get("parts")), ctx));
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
