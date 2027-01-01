package net.krz.skriptts.addons;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.function.BiConsumer;
import net.krz.skriptts.api.Extension;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * PlaceholderAPI placeholders, read and served. PlaceholderAPI stays
 * an optional external plugin: without it the value expression yields
 * no value and requests never arrive, but scripts using the addon
 * still load. The expansions registered with PAPI follow the prefixes
 * of the loaded handlers, re-read after every load.
 */
final class PlaceholdersAddon extends Addon {

    private final JavaPlugin plugin;
    private Extension on;
    // Null without PlaceholderAPI.
    private Placeholders placeholders;

    PlaceholdersAddon(JavaPlugin plugin) {
        this.plugin = plugin;
    }

    @Override
    void register(Extension on) {
        this.on = on;
        on
                .expression("placeholderValue", call -> {
                    Player target = call.player("player");
                    String text = call.text("text");
                    if (placeholders == null || target == null || text == null) return null;
                    // Documented bare form: a text holding no %...%
                    // token is a single placeholder name, so wrap it
                    // for PAPI to resolve; a text with tokens is
                    // formatted as a whole. Placeholders nobody
                    // resolves stay literal, per PAPI's own contract.
                    return placeholders.parse(target, text.contains("%") ? text : "%" + text + "%");
                })
                .expression("placeholderIdentifier", call -> call.eventValue("placeholderIdentifier"))
                .expression("placeholderPrefix", call -> call.eventValue("placeholderPrefix"))
                .statement("setPlaceholderResult", call -> call.setEventResult("placeholderResult", call.text("text")))
                .event("placeholderRequest")
                .onScriptsLoaded(() -> {
                    if (placeholders == null) return;
                    Set<String> prefixes = new LinkedHashSet<>();
                    for (Map<String, Object> args : on.handlerArgs("placeholderRequest")) {
                        if (args.get("prefixes") instanceof List<?> list) {
                            for (Object p : list) {
                                if (p instanceof String s && !s.isBlank()) prefixes.add(s);
                            }
                        }
                    }
                    placeholders.sync(prefixes);
                });
    }

    /**
     * PlaceholderAPI is an optional external plugin (softdepend).
     * The bridge class is the only one touching its API, and it is
     * instantiated only when the plugin is actually present, so a
     * server without PlaceholderAPI runs the engine unchanged.
     */
    @Override
    void start() {
        if (plugin.getServer().getPluginManager().getPlugin("PlaceholderAPI") == null) return;
        try {
            placeholders = new Placeholders(plugin, this::handlePlaceholderRequest, plugin.getLogger());
            plugin.getLogger().info("skript-ts: PlaceholderAPI bridge active");
        } catch (NoClassDefFoundError e) {
            plugin.getLogger().warning("skript-ts: PlaceholderAPI is present but its API could not be linked; placeholder features are inactive");
        }
    }

    @Override
    void stop(BiConsumer<String, Runnable> steps) {
        if (placeholders != null) steps.accept("Placeholders.shutdown", placeholders::shutdown);
    }

    /**
     * PlaceholderAPI may call from asynchronous threads (its parse
     * entry points are used from async chat and the like), but script
     * bodies belong on the main thread. Serve directly when already
     * there — the engine's own placeholder reads run on the main
     * thread and must not deadlock waiting for it — and hop through
     * the scheduler otherwise, with a bounded wait.
     */
    private String handlePlaceholderRequest(String prefix, String identifier, Player player) {
        if (Bukkit.isPrimaryThread()) {
            return firePlaceholderRequest(prefix, identifier, player);
        }
        try {
            return plugin.getServer().getScheduler()
                    .callSyncMethod(plugin, () -> firePlaceholderRequest(prefix, identifier, player))
                    .get(2, TimeUnit.SECONDS);
        } catch (Exception e) {
            plugin.getLogger().warning("skript-ts: placeholder request for prefix '" + prefix + "' could not be served: " + e.getMessage());
            return null;
        }
    }

    /**
     * Serve one PlaceholderAPI request on the main thread: run every
     * placeholderRequest handler that lists the prefix and return the
     * result they set (null when none did, which leaves the
     * placeholder unresolved). The player is null for offline or
     * console requests.
     */
    private String firePlaceholderRequest(String prefix, String identifier, Player player) {
        Map<String, Object> values = Map.of("placeholderPrefix", prefix, "placeholderIdentifier", identifier);
        Object result = on.fireForResults("placeholderRequest", player, values,
                args -> args.get("prefixes") instanceof List<?> list && list.contains(prefix))
                .get("placeholderResult");
        return result == null ? null : String.valueOf(result);
    }
}
