package net.krz.skriptts.addons;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BiConsumer;
import java.util.function.Function;
import net.krz.skriptts.api.Extension;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * The addons that are shipped inside the engine jar. SkriptTsPlugin
 * is the only class of the core that knows of them.
 */
public final class Addons {

    private final Map<String, Addon> addons = new LinkedHashMap<>();
    /** In the order they started; they stop in the opposite one. */
    private final List<Addon> running = new ArrayList<>();

    /** @param config config.json, empty when there is none */
    public Addons(JavaPlugin plugin, Map<?, ?> config) {
        addons.put("files", new FilesAddon(plugin));
        addons.put("database", new DatabaseAddon(plugin));
        addons.put("websockets", new WebSocketsAddon(plugin));
        addons.put("cloudflare", new CloudflareAddon(plugin, section(config, "cloudflare")));
        addons.put("http", new HttpAddon(plugin, section(config, "http")));
        addons.put("timers", new TimersAddon(plugin));
        addons.put("placeholders", new PlaceholdersAddon(plugin));
    }

    private static Map<?, ?> section(Map<?, ?> config, String name) {
        return config.get(name) instanceof Map<?, ?> section ? section : Map.of();
    }

    /** Declare every addon's constructs on the registration that {@code namespaces} gives for its name. */
    public void register(Function<String, Extension> namespaces) {
        addons.forEach((name, addon) -> addon.register(namespaces.apply(name)));
    }

    /** Set up what the handlers of the addons need. */
    public void start() {
        for (Addon addon : addons.values()) {
            addon.start();
            running.add(addon);
        }
    }

    /** The scripts are about to be replaced. */
    public void programEnds() {
        running.forEach(Addon::programEnds);
    }

    /** Take the addons down; {@code steps} runs each named step, whatever became of the one before. */
    public void stop(BiConsumer<String, Runnable> steps) {
        for (Addon addon : running.reversed()) addon.stop(steps);
    }
}
