package net.krz.skriptts;

import net.kyori.adventure.text.Component;
import org.bukkit.entity.Player;

import static net.krz.skriptts.Texts.*;
import static net.krz.skriptts.Values.*;

/**
 * The Tab player list: the header and footer shown above and
 * below it, a player's name in it, and a player's relative
 * order in it. Texts go through shownText, so formatting
 * behaves exactly like send and setSidebar; a side given with
 * no value changes nothing at all, as does a target that is no
 * player or no longer online. Nothing here is kept by the
 * feature itself: the header and footer and the name and order
 * live on the player, so
 * they survive a script reload with the player still online and
 * are gone when the player rejoins (and after a restart, which
 * is a rejoin). resetTabName hands Paper null, which it reads as
 * "the same as the player name". setTabOrder is Paper's own
 * broadcast: it stores the order and sends the update packet to
 * everyone who can see the player (themselves included). Paper
 * rejects a negative order, so a number that rounds below zero
 * changes nothing, like a value that is no number.
 */
final class TabListFeature extends Feature {
    TabListFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("setTabList", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target && target.isOnline()) {
                boolean hasHeader = stmt.get("header") != null;
                boolean hasFooter = stmt.get("footer") != null;
                Component header = hasHeader ? shownComponent(stmt.get("header"), ctx) : null;
                Component footer = hasFooter ? shownComponent(stmt.get("footer"), ctx) : null;
                // A given side with no value leaves the whole
                // list as it is, like a title part that does not
                // count (TitlesFeature).
                if ((!hasHeader || header != null) && (!hasFooter || footer != null)) {
                    // The other side is what the player shows now:
                    // sendPlayerListHeaderAndFooter carries both.
                    if (header == null) header = orEmpty(target.playerListHeader());
                    if (footer == null) footer = orEmpty(target.playerListFooter());
                    target.sendPlayerListHeaderAndFooter(header, footer);
                }
            }
            cont.run();
        });
        on.statement("setTabName", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target && target.isOnline()) {
                Component name = shownComponent(stmt.get("name"), ctx);
                if (name != null) target.playerListName(name);
            }
            cont.run();
        });
        on.statement("resetTabName", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target && target.isOnline()) {
                target.playerListName(null);
            }
            cont.run();
        });
        on.statement("setTabOrder", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target && target.isOnline()
                    && evalExpr(node(stmt.get("order")), ctx) instanceof Number n) {
                double value = n.doubleValue();
                long rounded = Math.round(value);
                // Paper refuses a negative order; a value that is
                // not finite or rounds outside the int range
                // changes nothing either.
                if (Double.isFinite(value) && rounded >= 0 && rounded <= Integer.MAX_VALUE) {
                    target.setPlayerListOrder((int) rounded);
                }
            }
            cont.run();
        });
    }

    /** A shown text as a component, or null when it has no value. */
    private Component shownComponent(Object textNode, Engine.Ctx ctx) {
        Object shown = evalShown(node(textNode), ctx);
        return shown == null ? null : LEGACY.deserialize(stringify(shown));
    }

    private static Component orEmpty(Component component) {
        return component == null ? Component.empty() : component;
    }
}
