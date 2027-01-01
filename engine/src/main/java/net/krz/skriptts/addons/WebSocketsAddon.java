package net.krz.skriptts.addons;

import java.util.HashMap;
import java.util.Map;
import java.util.function.BiConsumer;
import net.krz.skriptts.api.Extension;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * WebSocket client connections: commands go to the connection
 * manager; open / message / close come back as events.
 */
final class WebSocketsAddon extends Addon {

    private final JavaPlugin plugin;
    private Extension on;
    private WebSockets websockets;

    WebSocketsAddon(JavaPlugin plugin) {
        this.plugin = plugin;
    }

    @Override
    void register(Extension on) {
        this.on = on;
        on
                .statement("wsConnect", call -> {
                    String url = call.text("url");
                    if (url != null) websockets.connect(String.valueOf(call.value("id")), url);
                })
                .statement("wsSend", call -> {
                    String message = call.text("message");
                    if (message != null) websockets.send(String.valueOf(call.value("id")), message);
                })
                .statement("wsDisconnect", call -> websockets.disconnect(String.valueOf(call.value("id"))))
                .expression("wsText", call -> call.eventValue("wsText"))
                .expression("wsId", call -> call.eventValue("wsId"))
                .event("wsOpen")
                .event("wsMessage")
                .event("wsClose");
    }

    @Override
    void start() {
        websockets = new WebSockets(new WebSockets.Events() {
            @Override
            public void onOpen(String id) {
                fireWsEvent("wsOpen", id, null);
            }

            @Override
            public void onMessage(String id, String text) {
                fireWsEvent("wsMessage", id, text);
            }

            @Override
            public void onClose(String id) {
                fireWsEvent("wsClose", id, null);
            }

            @Override
            public void onError(String id, String message) {
                plugin.getLogger().warning("websocket '" + id + "' error: " + message);
            }
        }, plugin.getLogger());
    }

    @Override
    void stop(BiConsumer<String, Runnable> steps) {
        steps.accept("WebSockets.closeAll", websockets::closeAll);
    }

    /**
     * WebSocket events arrive on the client's threads: hop to the
     * main thread, then fire the builtin event with the connection
     * id (and, for messages, the received text) as event values.
     */
    private void fireWsEvent(String event, String id, String text) {
        plugin.getServer().getScheduler().runTask(plugin, () -> {
            Map<String, Object> values = new HashMap<>();
            values.put("wsId", id);
            if (text != null) values.put("wsText", text);
            on.fire(event, null, values, args -> true);
        });
    }
}
