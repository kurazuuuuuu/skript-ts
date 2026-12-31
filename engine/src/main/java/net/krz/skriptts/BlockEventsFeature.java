package net.krz.skriptts;


/** Block events: the handlers of its node kinds, and what only they use. */
final class BlockEventsFeature extends Feature {
    BlockEventsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.expression("clickedEntity", (expr, ctx) -> ctx.clickedEntity);
    }
}
