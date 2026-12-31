package net.krz.skriptts;

import org.bukkit.Location;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerMoveEvent;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Areas: the handlers of its node kinds, the server events it fires, and what only they use. */
final class AreasFeature extends Feature implements Listener {
    /** The area names each online player is currently inside, by player id (ext-events U3). */
    private final Map<UUID, Set<String>> areaMembership = new HashMap<>();

    AreasFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.expression("pastEventLocation", (expr, ctx) -> ctx.pastEventLocation);
        on.expression("areaName", (expr, ctx) -> ctx.areaName);
    }

    // ------------------------------------------------------------------
    // Smelt and move events (ext-events U1/U2, core language —
    // both headers exist in the original and were probed against
    // the real Skript 2.17.1), plus the engine-only area
    // enter/leave events (U3), which ride the same move listener:
    // whenever a player's BLOCK position changes, the engine
    // compares the destination against every defineArea cuboid
    // and fires the transition events. A move cancelled by a
    // move handler never happened, so it produces no area
    // transition either.
    // ------------------------------------------------------------------

    @EventHandler
    public void onPlayerMove(PlayerMoveEvent event) {
        Location from = event.getFrom();
        Location to = event.getTo();
        // Look-only changes are not moves (probed in the
        // original: rotating the head fires nothing).
        if (from.getX() == to.getX() && from.getY() == to.getY() && from.getZ() == to.getZ()) {
            return;
        }
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.eventLocation = to.clone();
        ctx.pastEventLocation = from.clone();
        ctx.cancellable = event;
        engine.fireEvent("move", ctx, false);
        if (event.isCancelled()) return;
        if (from.getBlockX() != to.getBlockX()
                || from.getBlockY() != to.getBlockY()
                || from.getBlockZ() != to.getBlockZ()) {
            updateAreas(event.getPlayer(), from, to);
        }
    }

    /** Record the areas a player is inside without firing any event (the join baseline). */
    @Override
    void playerJoins(Player player) {
        // Area tracking baseline (ext-events U3): the areas a
        // player spawns inside are recorded silently — entering
        // is a transition, and there is none at join.
        Set<String> inside = new HashSet<>();
        for (Engine.AreaDef area : engine.areas()) {
            if (area.contains(player.getLocation())) inside.add(area.name());
        }
        areaMembership.put(player.getUniqueId(), inside);
    }

    @Override
    void playerQuits(Player player) {
        areaMembership.remove(player.getUniqueId());
    }

    /** Fire areaEnter / areaLeave for every area whose membership the block move changed. */
    private void updateAreas(Player player, Location from, Location to) {
        Set<String> before = areaMembership.computeIfAbsent(player.getUniqueId(), id -> {
            // No baseline (e.g. the program was reloaded while the
            // player was online): derive it from the origin side.
            Set<String> s = new HashSet<>();
            for (Engine.AreaDef area : engine.areas()) {
                if (area.contains(from)) s.add(area.name());
            }
            return s;
        });
        for (Engine.AreaDef area : engine.areas()) {
            boolean was = before.contains(area.name());
            boolean now = area.contains(to);
            if (was == now) continue;
            Engine.Ctx ctx = baseCtx(player);
            ctx.areaName = area.name();
            ctx.eventLocation = to.clone();
            ctx.pastEventLocation = from.clone();
            if (now) {
                before.add(area.name());
                engine.fireEvent("areaEnter", ctx, false);
            } else {
                before.remove(area.name());
                engine.fireEvent("areaLeave", ctx, false);
            }
        }
    }
}
