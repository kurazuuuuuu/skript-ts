package net.krz.skriptts;

import io.papermc.paper.connection.PlayerGameConnection;
import io.papermc.paper.event.player.PlayerCustomClickEvent;
import net.kyori.adventure.key.Key;
import net.kyori.adventure.nbt.api.BinaryTagHolder;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.TextComponent;
import net.kyori.adventure.text.event.ClickEvent;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import static net.krz.skriptts.Texts.*;
import static net.krz.skriptts.Values.*;

/**
 * Choices in the chat: clickable labels, and the one answer each offer
 * takes. A click is a packet the client can send at any time and with any
 * content, so it counts only when it names a choice of an offer that is
 * open for the very player who sent it.
 */
final class ChoicesFeature extends Feature implements Listener {
    private static final String NAMESPACE = "skript-ts";
    private static final String PATH = "choice/";

    /** Also in src/features/choices/api.ts. */
    private static final double DEFAULT_SECONDS = 60;

    /** What a player can still click: the choice keys by the path of their click, until a time of {@link System#nanoTime}. */
    private record Offer(Map<String, String> keys, long start, double seconds) {
        boolean open() {
            return (System.nanoTime() - start) / 1e9 < seconds;
        }
    }

    /** The open offers of each player, by the id the script gave them. */
    private final Map<UUID, Map<String, Offer>> offers = new HashMap<>();

    ChoicesFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("sendChoices", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target) {
                Map<String, String> keys = new HashMap<>();
                TextComponent.Builder line = Component.text();
                String offer = PATH + UUID.randomUUID() + "/";
                for (Object o : list(stmt.get("choices"))) {
                    Map<String, Object> choice = node(o);
                    String label = renderText(node(choice.get("label")), ctx);
                    if (label.isEmpty()) continue;
                    String path = offer + choice.get("key");
                    if (!keys.isEmpty()) line.append(Component.text("  "));
                    keys.put(path, str(choice.get("key")));
                    // The API wants a payload; the key says it all.
                    line.append(Component.text().append(LEGACY.deserialize(label)).clickEvent(
                            ClickEvent.custom(Key.key(NAMESPACE, path), BinaryTagHolder.binaryTagHolder("0b"))));
                }
                double seconds = evalExpr(node(stmt.get("seconds")), ctx) instanceof Number n ? n.doubleValue() : 0;
                if (!(seconds > 0 && seconds < Double.POSITIVE_INFINITY)) seconds = DEFAULT_SECONDS;
                offers.computeIfAbsent(target.getUniqueId(), id -> new HashMap<>())
                        .put(str(stmt.get("id")), new Offer(keys, System.nanoTime(), seconds));
                if (!keys.isEmpty()) target.sendMessage(line);
            }
            cont.run();
        });
    }

    @EventHandler
    public void onClick(PlayerCustomClickEvent event) {
        if (!event.getIdentifier().namespace().equals(NAMESPACE)
                || !(event.getCommonConnection() instanceof PlayerGameConnection connection)) return;
        Player player = connection.getPlayer();
        Map<String, Offer> open = offers.get(player.getUniqueId());
        if (open == null) return;
        String path = event.getIdentifier().value();
        for (Map.Entry<String, Offer> entry : open.entrySet()) {
            String key = entry.getValue().keys().get(path);
            if (key == null) continue;
            String id = entry.getKey();
            // Before the handlers run: they may offer the same id again.
            open.remove(id);
            if (entry.getValue().open()) {
                engine.fireExtensionEvent(NAMESPACE + ":choice", player, Map.of("choiceKey", key),
                        args -> id.equals(args.get("id")), null);
            }
            return;
        }
    }

    @Override
    void playerQuits(Player player) {
        offers.remove(player.getUniqueId());
    }

    @Override
    void programEnds() {
        offers.clear();
    }
}
