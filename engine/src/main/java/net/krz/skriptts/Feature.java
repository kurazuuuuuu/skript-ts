package net.krz.skriptts;

import java.util.Map;

/**
 * One feature of the engine: it registers a handler for every node kind
 * it adds to the language. Listed in {@link Features}.
 */
abstract class Feature extends Evaluator {

    final Engine engine;

    Feature(Engine engine) {
        super(engine.logger, engine.kinds);
        this.engine = engine;
    }

    abstract void register(Kinds on);

    // The engine's, under the names it uses itself.

    final String renderText(Map<String, Object> text, Engine.Ctx ctx) {
        return engine.renderText(text, ctx);
    }

    final Engine.Store storeFor(Map<String, Object> varNode, Engine.Ctx ctx) {
        return engine.storeFor(varNode, ctx);
    }

    final String varKey(Map<String, Object> varNode, Engine.Ctx ctx) {
        return engine.varKey(varNode, ctx);
    }
}
