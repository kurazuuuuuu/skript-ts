package net.krz.skriptts;

import com.destroystokyo.paper.event.server.ServerTickEndEvent;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerMoveEvent;
import org.bukkit.util.NumberConversions;

import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static net.krz.skriptts.Values.*;

/** Areas: the handlers of its node kinds, the server events it fires, and what only they use. */
final class AreasFeature extends Feature implements Listener {
    /** Where each online player was when they last changed blocks, and in which areas. */
    private final Map<UUID, Place> places = new HashMap<>();

    /**
     * @param at the exact position
     * @param areas the areas of the program that {@code inside} was found with
     * @param inside the names of the areas around it
     */
    private record Place(Location at, List<Engine.AreaDef> areas, Set<String> inside) {
        /** Whether nothing has changed since: the same block, the same program. */
        boolean isStill(Player player, List<Engine.AreaDef> current) {
            return areas == current
                    && at.getBlockX() == NumberConversions.floor(player.getX())
                    && at.getBlockY() == NumberConversions.floor(player.getY())
                    && at.getBlockZ() == NumberConversions.floor(player.getZ())
                    && player.getWorld().equals(at.getWorld());
        }
    }

    AreasFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.expression("pastEventLocation", (expr, ctx) -> ctx.pastEventLocation);
        on.expression("areaName", (expr, ctx) -> ctx.areaName);
        on.condition("inArea", (cond, ctx) -> {
            Location at = asLocation(evalExpr(node(cond.get("target")), ctx));
            Object name = evalExpr(node(cond.get("name")), ctx);
            return at != null && name != null && areasAround(at, engine.areas()).contains(name.toString());
        });
    }

    // ------------------------------------------------------------------
    // The move event (ext-events U2, core language — the header
    // exists in the original and was probed against the real
    // Skript 2.17.1).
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
    }

    // ------------------------------------------------------------------
    // Area enter / leave (ext-events U3, engine-only).
    // ------------------------------------------------------------------

    /**
     * The transitions are found by looking where the players are once a
     * tick, not by following the events that move them: walking, a
     * teleport, joining, respawning, a vehicle and a change of world all
     * end up here, and whatever happens to a player within one tick
     * counts once, with where it left them. Looking costs a comparison of
     * the block position per player, and nothing in a program without
     * areas.
     */
    @EventHandler
    public void onTickEnd(ServerTickEndEvent event) {
        List<Engine.AreaDef> areas = engine.areas();
        if (!areas.isEmpty()) lookAt(Bukkit.getOnlinePlayers(), areas);
        else if (!places.isEmpty()) places.clear();
    }

    void lookAt(Collection<? extends Player> players, List<Engine.AreaDef> areas) {
        for (Player player : players) {
            Place last = places.get(player.getUniqueId());
            if (last != null && last.isStill(player, areas)) continue;
            Location now = player.getLocation();
            Place place = new Place(now, areas, areasAround(now, areas));
            // Before the handlers run: one that moves the player again
            // is seen in the next tick, against this place.
            places.put(player.getUniqueId(), place);
            // Someone who has just joined comes from nowhere.
            Location from = last == null ? null : last.at();
            if (last != null) fireLeaves(player, last.inside(), place, from);
            for (String name : place.inside()) {
                if (last == null || !last.inside().contains(name)) fire("areaEnter", player, name, now, from);
            }
        }
    }

    /** Leaving the server leaves the areas, so that every enter is followed by one leave. */
    @Override
    void playerQuits(Player player) {
        Place last = places.remove(player.getUniqueId());
        if (last == null) return;
        List<Engine.AreaDef> areas = engine.areas();
        fireLeaves(player, last.inside(), new Place(player.getLocation(), areas, Set.of()), last.at());
    }

    /** An area that a reload has taken away has nothing left to leave. */
    private void fireLeaves(Player player, Set<String> before, Place now, Location from) {
        for (String name : before) {
            if (now.inside().contains(name)) continue;
            if (now.areas().stream().noneMatch(area -> area.name().equals(name))) continue;
            fire("areaLeave", player, name, now.at(), from);
        }
    }

    private void fire(String event, Player player, String name, Location to, Location from) {
        Engine.Ctx ctx = baseCtx(player);
        ctx.areaName = name;
        ctx.eventLocation = to.clone();
        ctx.pastEventLocation = from == null ? null : from.clone();
        engine.fireEvent(event, ctx, false);
    }

    /** The names of the areas around a location; cuboids of one name are one area. */
    private static Set<String> areasAround(Location at, List<Engine.AreaDef> areas) {
        Set<String> names = new LinkedHashSet<>();
        for (Engine.AreaDef area : areas) {
            if (area.contains(at)) names.add(area.name());
        }
        return names;
    }
}
