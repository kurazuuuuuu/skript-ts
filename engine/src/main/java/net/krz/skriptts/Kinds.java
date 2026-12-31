package net.krz.skriptts;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Which handler executes which node kind of a script. Every Feature
 * registers its kinds once, when the engine is created.
 */
final class Kinds {

    /**
     * Executes one statement, then runs {@code cont}: everything that
     * follows it. A statement that never runs it ends the trigger, one
     * that runs it later suspends it (see Engine.execRange).
     */
    interface Statement {
        void exec(Map<String, Object> stmt, Engine.Ctx ctx, Runnable cont);
    }

    /** Evaluates one expression; null is "no value". */
    interface Expression {
        Object eval(Map<String, Object> expr, Engine.Ctx ctx);
    }

    interface Condition {
        boolean test(Map<String, Object> cond, Engine.Ctx ctx);
    }

    final Map<String, Statement> statements = new HashMap<>();
    final Map<String, Expression> expressions = new HashMap<>();
    final Map<String, Condition> conditions = new HashMap<>();

    void statement(String kind, Statement handler) {
        put(statements, kind, handler);
    }

    void statement(List<String> kinds, Statement handler) {
        for (String kind : kinds) put(statements, kind, handler);
    }

    void expression(String kind, Expression handler) {
        put(expressions, kind, handler);
    }

    void expression(List<String> kinds, Expression handler) {
        for (String kind : kinds) put(expressions, kind, handler);
    }

    void condition(String kind, Condition handler) {
        put(conditions, kind, handler);
    }

    private static <H> void put(Map<String, H> handlers, String kind, H handler) {
        if (handlers.put(kind, handler) != null) {
            throw new IllegalStateException("two features handle the node kind '" + kind + "'");
        }
    }
}
