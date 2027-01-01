package net.krz.skriptts;

import net.krz.skriptts.api.Call;
import net.krz.skriptts.api.Extension;
import org.bukkit.plugin.Plugin;

import java.lang.reflect.InvocationTargetException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.logging.Logger;

import static net.krz.skriptts.Values.*;

/**
 * The plugin APIs the loaded scripts declare (definePluginApi,
 * docs/reference/plugin-apis.md). Each namespace becomes an extension
 * whose handlers call the plugin, as the scripts' {@code pluginApis}
 * records say.
 */
final class PluginApis {

    /** What the server offers. */
    interface Host {
        /** The plugin with the name when it is there and enabled, else null. */
        Plugin plugin(String name);

        /** The service registered for the type, or null. */
        Object service(Class<?> type);
    }

    /** One namespace. */
    private static final class Api {
        final Map<String, Object> target;
        final Extension extension;
        /** What the scripts use of it so far, by name. */
        final Map<String, Object> constructs = new HashMap<>();
        /** Null when the plugin is not there, or no longer. */
        Plugin plugin;
        /** The type its calls start on. */
        Class<?> root;

        Api(Map<String, Object> target, Extension extension) {
            this.target = target;
            this.extension = extension;
        }
    }

    private final Plugin owner;
    private final Extensions extensions;
    private final Host host;
    private final Logger logger;
    private final Map<String, Api> byNamespace = new LinkedHashMap<>();

    PluginApis(Plugin owner, Extensions extensions, Host host, Logger logger) {
        this.owner = owner;
        this.extensions = extensions;
        this.host = host;
        this.logger = logger;
    }

    /** The scripts are about to be loaded again. */
    void clear() {
        for (Api api : byNamespace.values()) api.extension.unregister();
        byNamespace.clear();
    }

    /** A plugin stops: let go of its classes. Its API is unavailable until the next reload. */
    void pluginDisabled(Plugin plugin) {
        for (Api api : byNamespace.values()) {
            if (api.plugin != plugin) continue;
            api.plugin = null;
            api.root = null;
        }
    }

    /**
     * What one script's declaration added, so it can all be taken
     * back: the namespaces it created, and the constructs it added to
     * one an earlier script had made. {@link #rollback} is idempotent.
     */
    final class Checkpoint {
        private final Map<String, Api> created = new LinkedHashMap<>();
        private final List<Added> added = new ArrayList<>();
        private boolean rolledBack;
    }

    /** One construct a declaration added to the namespace named. */
    private record Added(String namespace, String category, String name) {
    }

    /** Start a declaration; pair it with {@link #declare(Map, Checkpoint)}. */
    Checkpoint begin() {
        return new Checkpoint();
    }

    /**
     * Take back everything a refused script declared: namespaces it
     * created are unregistered whole, constructs it added to an
     * existing namespace are removed, so a later script is not
     * refused for contradicting a script that never loaded.
     */
    void rollback(Checkpoint checkpoint) {
        if (checkpoint == null || checkpoint.rolledBack) return;
        checkpoint.rolledBack = true;
        for (Added added : checkpoint.added) {
            Api api = byNamespace.get(added.namespace());
            if (api != null) api.constructs.remove(added.name());
            extensions.removeConstruct(added.namespace(), added.category(), added.name());
        }
        for (Map.Entry<String, Api> entry : checkpoint.created.entrySet()) {
            Api api = byNamespace.remove(entry.getKey());
            if (api != null) api.extension.unregister();
        }
    }

    /**
     * Look up what a script uses. That a plugin is not installed is a
     * warning; that it is, but does not have what the script calls, is
     * the reason returned for which the script cannot load. A refusal
     * here takes back whatever this script declared before it.
     */
    String declare(Map<?, ?> script) {
        return declare(script, begin());
    }

    /**
     * As {@link #declare(Map)}, against a checkpoint the caller keeps:
     * when the load refuses the script after this returns null (the
     * extension check), the caller rolls the checkpoint back.
     */
    String declare(Map<?, ?> script, Checkpoint checkpoint) {
        if (!(script.get("pluginApis") instanceof Map<?, ?> declared)) return null;
        try {
            for (Map.Entry<?, ?> entry : declared.entrySet()) {
                String refusal = declare(String.valueOf(entry.getKey()), node(entry.getValue()), checkpoint);
                if (refusal != null) {
                    rollback(checkpoint);
                    return refusal;
                }
            }
        } catch (RuntimeException e) {
            rollback(checkpoint);
            throw e;
        }
        return null;
    }

    private String declare(String namespace, Map<String, Object> declared, Checkpoint checkpoint) {
        Map<String, Object> target = new HashMap<>(declared);
        List<String> categories = List.of("statements", "expressions", "conditions");
        target.keySet().removeAll(categories);
        Api api = byNamespace.get(namespace);
        if (api == null) {
            Extension extension = extensions.registerPluginApi(owner, namespace);
            if (extension == null) return "'" + namespace + "' is the namespace of an extension; give the plugin API another";
            api = new Api(target, extension);
            String refusal = connect(namespace, api);
            if (refusal != null) {
                extension.unregister();
                return refusal;
            }
            byNamespace.put(namespace, api);
            checkpoint.created.put(namespace, api);
        } else if (!api.target.equals(target)) {
            return "another script declares '" + namespace + "' for something else";
        }
        for (String category : categories) {
            if (!(declared.get(category) instanceof Map<?, ?> constructs)) continue;
            for (Map.Entry<?, ?> construct : constructs.entrySet()) {
                String refusal = add(namespace, api, category, String.valueOf(construct.getKey()), node(construct.getValue()), checkpoint);
                if (refusal != null) return refusal;
            }
        }
        return null;
    }

    /** Find the plugin and the type the calls start on. */
    private String connect(String namespace, Api api) {
        String name = str(api.target.get("plugin"));
        Plugin plugin = host.plugin(name);
        api.extension.condition("available", call -> api.plugin != null && (isStatic(api) || receiver(api) != null));
        if (plugin == null) {
            logger.warning("skript-ts: the plugin " + name + " is not there, so '" + namespace
                    + "' does nothing: no statement of it has an effect, no expression a value, and its conditions are false");
            return null;
        }
        String type = str(api.target.getOrDefault("service", api.target.get("statics")));
        ClassLoader loader = plugin.getClass().getClassLoader();
        try {
            api.root = type == null ? plugin.getClass() : Class.forName(type, false, loader);
        } catch (ClassNotFoundException | LinkageError e) {
            return namespace + ": " + titleOf(plugin) + " has no class " + type;
        }
        if (api.root.getClassLoader() != loader) {
            return namespace + ": " + type + " is not a class of " + name + "; only the plugin's own can be used";
        }
        if (PluginCall.isInternal(api.root)) return namespace + ": " + api.root.getName() + " is not public API";
        api.plugin = plugin;
        if (api.target.containsKey("service") && receiver(api) == null) {
            logger.warning("skript-ts: " + name + " is there, but no plugin provides its " + api.root.getSimpleName()
                    + ", so '" + namespace + "' does nothing until one does");
        }
        return null;
    }

    private String add(String namespace, Api api, String category, String name, Map<String, Object> construct,
            Checkpoint checkpoint) {
        String id = namespace + ":" + name;
        Map<String, Object> described = Map.of("category", category, "construct", construct);
        Object known = api.constructs.get(name);
        if (known != null) return known.equals(described) ? null : "another script declares '" + id + "' differently";
        Map<String, String> types = new LinkedHashMap<>();
        if (construct.get("args") instanceof Map<?, ?> args) args.forEach((arg, type) -> types.put(String.valueOf(arg), str(type)));
        PluginCall found = null;
        if (api.plugin != null) {
            ClassLoader loader = api.plugin.getClass().getClassLoader();
            try {
                found = PluginCall.find(api.root, isStatic(api), list(construct.get("call")), types,
                        "conditions".equals(category) ? "boolean" : str(construct.get("returns")),
                        type -> type.getClassLoader() == loader);
            } catch (PluginCall.Mismatch | LinkageError e) {
                return id + " does not fit " + titleOf(api.plugin) + ": " + e.getMessage();
            }
        }
        PluginCall call = found;
        switch (category) {
            case "statements" -> api.extension.statement(name, c -> run(api, id, call, c));
            case "expressions" -> api.extension.expression(name, c -> run(api, id, call, c));
            default -> api.extension.condition(name, c -> Boolean.TRUE.equals(run(api, id, call, c)));
        }
        api.constructs.put(name, described);
        checkpoint.added.add(new Added(namespace, category, name));
        return null;
    }

    private Object run(Api api, String id, PluginCall found, Call call) {
        if (api.plugin == null) return null;
        Object receiver = receiver(api);
        if (receiver == null && !isStatic(api)) return null;
        try {
            return found.run(receiver, call);
        } catch (PluginCall.Unfit e) {
            logger.warning("skript-ts: " + id + " was not called: " + e.getMessage());
        } catch (InvocationTargetException e) {
            logger.warning("skript-ts: " + id + ": " + titleOf(api.plugin) + " threw " + e.getCause());
        } catch (IllegalAccessException | LinkageError e) {
            logger.warning("skript-ts: " + id + " could not be called: " + e);
        }
        return null;
    }

    private static boolean isStatic(Api api) {
        return api.target.containsKey("statics");
    }

    /** What to call. A service is looked up each time: it may come late, or be replaced. */
    private Object receiver(Api api) {
        if (isStatic(api)) return null;
        return api.target.containsKey("service") ? host.service(api.root) : api.plugin;
    }

    private static String titleOf(Plugin plugin) {
        return plugin.getPluginMeta() == null ? plugin.getName()
                : plugin.getName() + " " + plugin.getPluginMeta().getVersion();
    }
}
