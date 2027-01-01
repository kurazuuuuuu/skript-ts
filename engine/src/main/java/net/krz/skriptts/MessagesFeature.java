package net.krz.skriptts;

import org.bukkit.Bukkit;
import org.bukkit.entity.Player;

import static net.krz.skriptts.Texts.*;
import static net.krz.skriptts.Values.*;

/** Messages: the handlers of its node kinds, and what only they use. */
final class MessagesFeature extends Feature {
    MessagesFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("send", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target) {
                target.sendMessage(LEGACY.deserialize(shownText(node(stmt.get("message")), ctx)));
            }
            cont.run();
        });
        on.statement("broadcast", (stmt, ctx, cont) -> {
            // Through the LEGACY serializer like the title /
            // action-bar paths (phase 27, review item R-8):
            // the engine's canonical text form carries §
            // codes (phase 15), and Component.text would
            // ship them to the client literally.
            Bukkit.getServer().broadcast(LEGACY.deserialize(shownText(node(stmt.get("message")), ctx)));
            cont.run();
        });
    }
}
