package net.krz.skriptts;

import org.bukkit.OfflinePlayer;
import org.bukkit.entity.Player;

import static net.krz.skriptts.Values.*;

/** Permissions: the handlers of its node kinds, and what only they use. */
final class PermissionsFeature extends Feature {
    PermissionsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.condition("hasPermission", (cond, ctx) -> {
            Object target = evalExpr(node(cond.get("target")), ctx);
            return target instanceof Player p && p.hasPermission(str(cond.get("permission")));
        });
        on.condition("isOp", (cond, ctx) -> {
            Object target = evalExpr(node(cond.get("target")), ctx);
            return target instanceof OfflinePlayer p && p.isOp();
        });
        on.condition("isOnline", (cond, ctx) -> {
            Object target = evalExpr(node(cond.get("target")), ctx);
            return target instanceof OfflinePlayer p && p.isOnline();
        });
    }
}
