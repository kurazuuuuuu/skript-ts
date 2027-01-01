package net.krz.skriptts.addons;

import java.util.HashMap;
import java.util.Map;
import java.util.function.BiConsumer;
import net.krz.skriptts.api.Extension;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * HTTP fetch / download (completions come back through fireHttpEvent
 * as event values) and env(), a JVM-start environment variable.
 */
final class HttpAddon extends Addon {

    private final JavaPlugin plugin;
    private final Map<?, ?> config;
    private Extension on;
    private Urls urls;

    /** @param config the http section of config.json */
    HttpAddon(JavaPlugin plugin, Map<?, ?> config) {
        this.plugin = plugin;
        this.config = config;
    }

    @Override
    void register(Extension on) {
        this.on = on;
        on
                .statement("httpFetch", call -> {
                    String url = call.text("url");
                    if (url != null) {
                        urls.fetchText(String.valueOf(call.value("id")), url, timeoutOf(call));
                    }
                })
                .statement("httpDownload", call -> {
                    String url = call.text("url");
                    if (url != null) {
                        urls.download(String.valueOf(call.value("id")), url, call.text("path"), timeoutOf(call));
                    }
                })
                .expression("httpId", call -> call.eventValue("httpId"))
                .expression("httpStatus", call -> call.eventValue("httpStatus"))
                .expression("httpBody", call -> call.eventValue("httpBody"))
                .expression("httpError", call -> call.eventValue("httpError"))
                .expression("httpSavedPath", call -> call.eventValue("httpSavedPath"))
                .expression("env", call -> {
                    String name = call.text("name");
                    return name == null ? null : System.getenv(name);
                })
                .condition("httpOk", call -> call.eventValue("httpId") != null && call.eventValue("httpError") == null)
                .event("httpResponse");
    }

    @Override
    void start() {
        // config.json may opt in to private / loopback targets (for
        // trusted local services only).
        boolean allowPrivateAddresses = Boolean.TRUE.equals(config.get("allowPrivateAddresses"));
        if (allowPrivateAddresses) {
            plugin.getLogger().warning("skript-ts: WARNING http.allowPrivateAddresses is ON in config.json — private/loopback HTTP targets and all ports are allowed. Do not use this setting on a production server.");
        }
        urls = new Urls(result -> plugin.getServer().getScheduler().runTask(plugin, () -> fireHttpEvent(result)),
                plugin.getDataFolder().toPath().resolve("files"), allowPrivateAddresses, plugin.getLogger());
    }

    @Override
    void stop(BiConsumer<String, Runnable> steps) {
        steps.accept("Urls.shutdown", urls::shutdown);
    }

    /**
     * HTTP completions arrive on the Urls worker threads; the plugin's
     * Completion hops them to the main thread before this runs, so
     * script bodies execute where they belong. The script-visible
     * error is the kind only — details stay in the server log.
     */
    private void fireHttpEvent(Urls.Result r) {
        Map<String, Object> values = new HashMap<>();
        values.put("httpId", r.id());
        if (r.status() != null) values.put("httpStatus", r.status());
        if (r.body() != null) values.put("httpBody", r.body());
        if (!r.ok() && r.errorKind() != null) values.put("httpError", r.errorKind());
        if (r.savedPath() != null) values.put("httpSavedPath", r.savedPath());
        on.fire("httpResponse", null, values, args -> true);
    }
}
