package net.krz.skriptts;

import net.kyori.adventure.text.Component;
import net.krz.skriptts.api.Extension;
import org.bukkit.entity.Player;

import java.util.Map;

import static net.krz.skriptts.Values.*;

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

    final Object evalShown(Map<String, Object> expr, Engine.Ctx ctx) {
        return engine.evalShown(expr, ctx);
    }

    /** A shown text as a component, or null when it has no value. */
    final Component shownComponent(Object textNode, Engine.Ctx ctx) {
        Object shown = evalShown(node(textNode), ctx);
        return shown == null ? null : Texts.LEGACY.deserialize(Texts.stringify(shown));
    }

    final String shownText(Map<String, Object> text, Engine.Ctx ctx) {
        return engine.shownText(text, ctx);
    }

    final Engine.Store storeFor(Map<String, Object> varNode, Engine.Ctx ctx) {
        return engine.storeFor(varNode, ctx);
    }

    final String varKey(Map<String, Object> varNode, Engine.Ctx ctx) {
        return engine.varKey(varNode, ctx);
    }
}
