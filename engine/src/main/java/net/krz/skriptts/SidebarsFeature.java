package net.krz.skriptts;

import org.bukkit.entity.Player;

import java.util.ArrayList;
import java.util.List;

import static net.krz.skriptts.Values.*;

/** Sidebars: the handlers of its node kinds, and what only they use. */
final class SidebarsFeature extends Feature {
    SidebarsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("setSidebar", (stmt, ctx, cont) -> {
            // Replace the target player's whole sidebar
            // (feedback D, engine-only; see Sidebars). Title
            // and lines go through renderText, so formatting
            // behaves exactly like send; a line with no value
            // renders as an empty line. A non-player target
            // is a no-op.
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target) {
                String title = renderText(node(stmt.get("title")), ctx);
                List<String> lines = new ArrayList<>();
                for (Object lineNode : list(stmt.get("lines"))) {
                    String line = renderText(node(lineNode), ctx);
                    lines.add(line == null ? "" : line);
                }
                Sidebars.set(target, title == null ? "" : title, lines);
            }
            cont.run();
        });
        on.statement("clearSidebar", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target) {
                Sidebars.clear(target);
            }
            cont.run();
        });
        on.condition("hasSidebar", (cond, ctx) -> {
            // Per-player sidebars (feedback D, engine-only):
            // false for a non-player target.
            Object target = evalExpr(node(cond.get("target")), ctx);
            return target instanceof Player p && Sidebars.has(p);
        });
        on.expression("sidebarTitle", (expr, ctx) -> {
            // Per-player sidebars (feedback D, engine-only):
            // the stored (already colorized) title text, or
            // no value when the target has no sidebar.
            Object target = evalExpr(node(expr.get("target")), ctx);
            return target instanceof Player p ? Sidebars.title(p) : null;
        });
        on.expression("sidebarLine", (expr, ctx) -> {
            Object target = evalExpr(node(expr.get("target")), ctx);
            Object index = evalExpr(node(expr.get("index")), ctx);
            if (target instanceof Player p && index instanceof Number n) {
                return Sidebars.line(p, (int) Math.round(n.doubleValue()));
            }
            return null;
        });
        on.expression("sidebarLineCount", (expr, ctx) -> {
            Object target = evalExpr(node(expr.get("target")), ctx);
            if (target instanceof Player p) {
                Integer count = Sidebars.lineCount(p);
                return count == null ? null : (double) count.intValue();
            }
            return null;
        });
    }

    @Override
    void playerQuits(Player player) {
        // The sidebar is per-player runtime state; forget it
        // before the quit handlers run so a read-back inside an
        // on-quit handler already sees no sidebar.
        Sidebars.forget(player);
    }

    @Override
    void programEnds() {
        // Sidebars are runtime display state owned by the old
        // program's scripts; a reload drops them all (restoring
        // the main scoreboard), like the timers.
        Sidebars.clearAll();
    }
}
