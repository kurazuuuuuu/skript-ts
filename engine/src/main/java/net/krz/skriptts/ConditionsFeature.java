package net.krz.skriptts;

import static net.krz.skriptts.Values.*;

/** Conditions: the handlers of its node kinds, and what only they use. */
final class ConditionsFeature extends Feature {
    ConditionsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.condition("equals", (cond, ctx) -> valuesEqual(
                evalExpr(node(cond.get("left")), ctx), evalExpr(node(cond.get("right")), ctx)));
        on.condition("notEquals", (cond, ctx) -> !valuesEqual(
                evalExpr(node(cond.get("left")), ctx), evalExpr(node(cond.get("right")), ctx)));
        on.condition("greaterThan", (cond, ctx) -> {
            Integer rel = numericRelation(
                    evalExpr(node(cond.get("left")), ctx), evalExpr(node(cond.get("right")), ctx));
            return rel != null && rel > 0;
        });
        on.condition("greaterOrEqual", (cond, ctx) -> {
            Integer rel = numericRelation(
                    evalExpr(node(cond.get("left")), ctx), evalExpr(node(cond.get("right")), ctx));
            return rel != null && rel >= 0;
        });
        on.condition("lessThan", (cond, ctx) -> {
            Integer rel = numericRelation(
                    evalExpr(node(cond.get("left")), ctx), evalExpr(node(cond.get("right")), ctx));
            return rel != null && rel < 0;
        });
        on.condition("lessOrEqual", (cond, ctx) -> {
            Integer rel = numericRelation(
                    evalExpr(node(cond.get("left")), ctx), evalExpr(node(cond.get("right")), ctx));
            return rel != null && rel <= 0;
        });
        on.condition("and", (cond, ctx) -> evalCond(node(cond.get("left")), ctx) && evalCond(node(cond.get("right")), ctx));
        on.condition("or", (cond, ctx) -> evalCond(node(cond.get("left")), ctx) || evalCond(node(cond.get("right")), ctx));
        on.condition("not", (cond, ctx) -> !evalCond(node(cond.get("cond")), ctx));
    }
}
