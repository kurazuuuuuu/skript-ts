package net.krz.skriptts;


/** Areas: the handlers of its node kinds, and what only they use. */
final class AreasFeature extends Feature {
    AreasFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.expression("pastEventLocation", (expr, ctx) -> ctx.pastEventLocation);
        on.expression("areaName", (expr, ctx) -> ctx.areaName);
    }
}
