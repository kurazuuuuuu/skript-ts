package net.krz.skriptts;


/** Player events: the handlers of its node kinds, and what only they use. */
final class PlayerEventsFeature extends Feature {
    PlayerEventsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.expression("chatMessage", (expr, ctx) -> ctx.chatMessage);
    }
}
