package net.krz.skriptts;

import net.krz.skriptts.Engine.Ctx;

import java.util.Map;
import java.util.logging.Logger;

import static net.krz.skriptts.Values.*;

/**
 * Evaluates conditions and expressions with the handlers of their
 * kinds. The engine and every feature extend it instead of calling each
 * other: a script function that calls itself passes here several times
 * per call, and one method less each time lets it nest deeper before
 * the server's stack is full.
 */
abstract class Evaluator {

    final Logger logger;
    final Kinds kinds;

    Evaluator(Logger logger, Kinds kinds) {
        this.logger = logger;
        this.kinds = kinds;
    }

    // ------------------------------------------------------------------
    // Conditions
    // ------------------------------------------------------------------

    final boolean evalCond(Map<String, Object> cond, Ctx ctx) {
        Kinds.Condition handler = kinds.conditions.get(kind(cond));
        if (handler == null) {
            logger.warning("skript-ts: unknown condition kind '" + kind(cond) + "'");
            return false;
        }
        return handler.test(cond, ctx);
    }

    // ------------------------------------------------------------------
    // Expressions
    // ------------------------------------------------------------------

    final Object evalExpr(Map<String, Object> expr, Ctx ctx) {
        Kinds.Expression handler = kinds.expressions.get(kind(expr));
        if (handler == null) {
            logger.warning("skript-ts: unknown expression kind '" + kind(expr) + "'");
            return null;
        }
        return handler.eval(expr, ctx);
    }
}
