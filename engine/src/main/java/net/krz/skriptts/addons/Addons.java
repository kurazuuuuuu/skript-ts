package net.krz.skriptts.addons;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.function.BiFunction;
import net.krz.skriptts.api.Extension;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * The addons that are shipped inside the engine jar. SkriptTsPlugin
 * is the only class of the core that knows of them.
 */
public final class Addons {

    /** By namespace, as in their index.ts. */
    private final Map<String, Addon> addons = new LinkedHashMap<>();
    /** In the order they started; they stop in the opposite one. */
    private final List<Addon> running = new ArrayList<>();

    /** @param config config.json, empty when there is none */
    public Addons(JavaPlugin plugin, Map<?, ?> config) {
        addons.put("skript-ts-files", new FilesAddon(plugin));
        addons.put("skript-ts-database", new DatabaseAddon(plugin));
        addons.put("skript-ts-websockets", new WebSocketsAddon(plugin));
        addons.put("skript-ts-cloudflare", new CloudflareAddon(plugin, section(config, "cloudflare")));
        addons.put("skript-ts-http", new HttpAddon(plugin, section(config, "http")));
        addons.put("skript-ts-timers", new TimersAddon(plugin));
        addons.put("skript-ts-placeholders", new PlaceholdersAddon(plugin));
    }

    private static Map<?, ?> section(Map<?, ?> config, String name) {
        return config.get(name) instanceof Map<?, ?> section ? section : Map.of();
    }

    /** Register every addon; {@code registry} takes a namespace and a version. */
    public void register(BiFunction<String, String, Extension> registry) {
        addons.forEach((namespace, addon) -> addon.register(registry.apply(namespace, addon.version())));
    }

    /** A script that uses these namespaces is being loaded: start the addons among them that do not run yet. */
    public void start(Set<?> namespaces) {
        addons.forEach((namespace, addon) -> {
            if (!namespaces.contains(namespace) || running.contains(addon)) return;
            addon.start();
            running.add(addon);
        });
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
