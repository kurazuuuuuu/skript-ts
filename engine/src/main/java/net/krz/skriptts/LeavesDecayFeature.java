package net.krz.skriptts;

import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.block.LeavesDecayEvent;

/** Leaves decay: the block about to decay, cancellable, in both runtimes. */
final class LeavesDecayFeature extends Feature implements Listener {
    LeavesDecayFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
    }

    @EventHandler
    public void onLeavesDecay(LeavesDecayEvent event) {
        Engine.Ctx ctx = baseCtx(null);
        ctx.eventBlock = event.getBlock();
        ctx.cancellable = event;
        engine.fireEvent("leavesDecay", ctx, false);
    }
}
