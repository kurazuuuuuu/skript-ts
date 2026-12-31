package net.krz.skriptts;

import net.krz.skriptts.api.Extension;
import org.bukkit.entity.Player;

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

    // What a feature with state of its own overrides. A feature that
    // implements Listener also has its @EventHandler methods registered.

    /** A player joins; the scripts' join handlers run after this. */
    void playerJoins(Player player) {
    }

    /** A player leaves; the scripts' quit handlers run after this. */
    void playerQuits(Player player) {
    }

    /** Adds what is reached through the extension mechanism instead of a node kind (docs/extensions.md). */
    void registerBuiltins(Extension on) {
    }

    /** The loaded program ends: a reload replaces it, or the plugin stops. Runs before the first load, too. */
    void programEnds() {
    }

    /** The context of an event with a player. */
    static Engine.Ctx baseCtx(Player player) {
        Engine.Ctx ctx = new Engine.Ctx();
        ctx.player = player;
        ctx.eventPlayer = player;
        return ctx;
    }

    // The engine's, under the names it uses itself.

    final String renderText(Map<String, Object> text, Engine.Ctx ctx) {
        return engine.renderText(text, ctx);
    }

    /** renderText, but null for an expression with no value. Evaluates the expression once. */
    final String textOrNull(Map<String, Object> text, Engine.Ctx ctx) {
        return switch (Values.kind(text)) {
            case "string", "format" -> renderText(text, ctx);
            default -> {
                Object value = evalExpr(text, ctx);
                yield value == null ? null : Texts.stringify(value);
            }
        };
    }

    final Engine.Store storeFor(Map<String, Object> varNode, Engine.Ctx ctx) {
        return engine.storeFor(varNode, ctx);
    }

    final String varKey(Map<String, Object> varNode, Engine.Ctx ctx) {
        return engine.varKey(varNode, ctx);
    }
}
