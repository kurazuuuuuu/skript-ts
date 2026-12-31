package net.krz.skriptts;

import net.krz.skriptts.Engine.Ctx;

import java.util.Map;

import static net.krz.skriptts.Values.*;

/** Conditions: the handlers of its node kinds, and what only they use. */
final class ConditionsFeature extends Feature {
    ConditionsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.condition("equals", this::operandsEqual);
        on.condition("notEquals", (cond, ctx) -> !operandsEqual(cond, ctx));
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

    private boolean operandsEqual(Map<String, Object> cond, Ctx ctx) {
        Map<String, Object> left = node(cond.get("left"));
        Map<String, Object> right = node(cond.get("right"));
        Object a = evalExpr(left, ctx);
        Object b = evalExpr(right, ctx);
        if (valuesEqual(a, b)) return true;
        // A type against a name written with item().
        if (!(a instanceof String sa && b instanceof String sb)) return false;
        return "item".equals(kind(right)) && sa.equalsIgnoreCase(writtenTypeName(sb))
                || "item".equals(kind(left)) && sb.equalsIgnoreCase(writtenTypeName(sa));
    }
}
