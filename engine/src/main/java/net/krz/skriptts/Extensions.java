package net.krz.skriptts;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.function.Predicate;
import java.util.logging.Logger;
import java.util.regex.Pattern;
import net.krz.skriptts.api.ConditionHandler;
import net.krz.skriptts.api.ExpressionHandler;
import net.krz.skriptts.api.Extension;
import net.krz.skriptts.api.SkriptTsApi;
import net.krz.skriptts.api.StatementHandler;
import org.bukkit.entity.Player;
import org.bukkit.plugin.Plugin;

/**
 * The extension registry behind {@link SkriptTsApi}: which plugin
 * handles each {@code <namespace>:<name>} id, and the load-time check
 * that refuses a script whose extensions are not all served.
 */
final class Extensions implements SkriptTsApi {

    /** The script handlers of extension events in the loaded program (implemented by the engine). */
    interface Firer {
        /**
         * Run the matching handlers; with a non-null results map,
         * collect what they answer through {@code Call.setEventResult}.
         */
        int fire(String id, Player player, Map<String, Object> values, Predicate<Map<String, Object>> argsMatch,
                Map<String, Object> results);

        /** The literal arguments of each handler of the event, in declaration order. */
        List<Map<String, Object>> handlerArgs(String id);
    }

    private static final Pattern NAMESPACE = Pattern.compile("[a-z][a-z0-9_-]*");
    private static final Pattern NAME = Pattern.compile("[a-z][A-Za-z0-9]*");
    private static final Pattern VERSION = Pattern.compile("\\d+\\.\\d+\\.\\d+");

    private final Logger logger;
    private final Map<String, Registration> byNamespace = new HashMap<>();
    private Firer firer;

    Extensions(Logger logger) {
        this.logger = logger;
    }

    void setFirer(Firer firer) {
        this.firer = firer;
    }

    /** The namespace of the engine's own builtins: never in a script's extensions record, never replaceable. */
    static final String BUILTIN_NAMESPACE = "skript-ts";

    /**
     * Register the engine's own builtin constructs (the TypeScript
     * side defines them under the same reserved namespace). Builtins
     * ship with the engine, so scripts carry no version for them.
     */
    synchronized Extension registerBuiltins(Plugin owner, String version) {
        Registration reg = new Registration(owner, BUILTIN_NAMESPACE, version);
        byNamespace.put(BUILTIN_NAMESPACE, reg);
        return reg;
    }

    /** How the namespaces of the addons in this jar (the addons package) begin; no plugin gets one. */
    static final String ADDON_PREFIX = BUILTIN_NAMESPACE + "-";

    /** Register an addon of this jar. Scripts ask for it like for any extension. */
    synchronized Extension registerAddon(Plugin owner, String namespace, String version) {
        Registration reg = new Registration(owner, namespace, version);
        byNamespace.put(namespace, reg);
        return reg;
    }

    /** The version of a registration that serves a plugin API; no script asks for one. */
    private static final String PLUGIN_API = "plugin API";

    /** Register the namespace of a plugin API (PluginApis), or null when an extension has it. */
    synchronized Extension registerPluginApi(Plugin owner, String namespace) {
        if (reserved(namespace) || byNamespace.containsKey(namespace)) return null;
        Registration reg = new Registration(owner, namespace, PLUGIN_API);
        byNamespace.put(namespace, reg);
        return reg;
    }

    @Override
    public synchronized Extension register(Plugin owner, String namespace, String version) {
        if (namespace == null || !NAMESPACE.matcher(namespace).matches()) {
            throw new IllegalArgumentException("invalid extension namespace: " + namespace);
        }
        if (version == null || !VERSION.matcher(version).matches()) {
            throw new IllegalArgumentException("extension version must be MAJOR.MINOR.PATCH: " + version);
        }
        if (reserved(namespace)) {
            throw new IllegalArgumentException("the namespace '" + namespace + "' is reserved for skript-ts itself");
        }
        Registration reg = new Registration(owner, namespace, version);
        Registration old = byNamespace.put(namespace, reg);
        logger.info("skript-ts: extension '" + namespace + "' " + version + " registered by "
                + owner.getName() + (old != null ? " (replacing " + old.owner.getName() + ")" : ""));
        return reg;
    }

    private static boolean reserved(String namespace) {
        return BUILTIN_NAMESPACE.equals(namespace) || namespace.startsWith(ADDON_PREFIX);
    }

    /** Run every registration's onScriptsLoaded listeners (after each load, on the main thread). */
    void scriptsLoaded() {
        List<Registration> registrations;
        synchronized (this) {
            registrations = List.copyOf(byNamespace.values());
        }
        for (Registration reg : registrations) {
            for (Runnable listener : reg.loadListeners) {
                Engine.attempt(logger, reg.namespace + ".onScriptsLoaded", listener);
            }
        }
    }

    /** Drop every registration of a plugin that is being disabled. */
    synchronized void unregisterAll(Plugin owner) {
        byNamespace.values().removeIf(reg -> reg.owner.equals(owner));
    }

    /**
     * Remove one construct handler of a plugin API namespace: the
     * rollback of a script PluginApis declared and the load then
     * refused (PluginApis.rollback). Categories are the plural names
     * of the IR records.
     */
    synchronized void removeConstruct(String namespace, String category, String name) {
        Registration reg = byNamespace.get(namespace);
        if (reg == null) return;
        switch (category) {
            case "statements" -> reg.statements.remove(name);
            case "expressions" -> reg.expressions.remove(name);
            case "conditions" -> reg.conditions.remove(name);
            default -> {
                // No other category is registered for a plugin API.
            }
        }
    }

    synchronized StatementHandler statement(String id) {
        Registration reg = registrationOf(id);
        return reg == null ? null : reg.statements.get(nameOf(id));
    }

    synchronized ExpressionHandler expression(String id) {
        Registration reg = registrationOf(id);
        return reg == null ? null : reg.expressions.get(nameOf(id));
    }

    synchronized ConditionHandler condition(String id) {
        Registration reg = registrationOf(id);
        return reg == null ? null : reg.conditions.get(nameOf(id));
    }

    private Registration registrationOf(String id) {
        int colon = id.indexOf(':');
        return colon < 0 ? null : byNamespace.get(id.substring(0, colon));
    }

    private static String nameOf(String id) {
        return id.substring(id.indexOf(':') + 1);
    }

    /**
     * Why a parsed script root cannot load, or null when every
     * extension it uses is served: each namespace in its
     * {@code extensions} record must be registered with a compatible
     * version, and every extension node must name a construct its
     * registration declares, in the right category. The namespaces in
     * its {@code pluginApis} record are those of PluginApis.
     *
     * What only the engine itself can serve is missing when script and
     * jar come from different versions of skript-ts; the message then
     * says what to do.
     */
    synchronized String checkScript(Map<?, ?> root) {
        Map<?, ?> required = root.get("extensions") instanceof Map<?, ?> m ? m : Map.of();
        for (Map.Entry<?, ?> entry : required.entrySet()) {
            String ns = String.valueOf(entry.getKey());
            String want = String.valueOf(entry.getValue());
            Registration reg = byNamespace.get(ns);
            if (reserved(ns) && (reg == null || !compatible(reg.version, want))) {
                return VERSIONS_DIFFER + (reg == null ? "the jar has no addon '" + ns + "' (names that begin with '"
                        + ADDON_PREFIX + "' are reserved for the addons of skript-ts; an extension of a plugin needs another name)"
                        : "the jar has the addon '" + ns + "' " + reg.version + ", not " + want);
            }
            if (reg == null) {
                return "extension '" + ns + "' " + want + " is not registered by any plugin";
            }
            if (reg.version.equals(PLUGIN_API)) {
                return "extension '" + ns + "' " + want + " is not registered; another script declares a plugin API of that name";
            }
            if (!compatible(reg.version, want)) {
                return "extension '" + ns + "' " + want + " is not served by the registered "
                        + reg.version + " (" + reg.owner.getName() + ")";
            }
        }
        Map<Object, Object> served = new HashMap<>(required);
        if (root.get("pluginApis") instanceof Map<?, ?> apis) served.putAll(apis);
        TreeSet<String> problems = new TreeSet<>();
        collectProblems(root.get("body"), served, problems);
        if (problems.isEmpty()) return null;
        String all = String.join("; ", problems);
        boolean own = all.contains("'" + BUILTIN_NAMESPACE + ":") || all.contains("'" + ADDON_PREFIX);
        return own ? VERSIONS_DIFFER + all : all;
    }

    private static final String VERSIONS_DIFFER = "the script was built with another version of skript-ts than this"
            + " skript-ts.jar; build it again, and use the jar of that same version: ";

    private void collectProblems(Object value, Map<?, ?> required, TreeSet<String> problems) {
        if (value instanceof List<?> list) {
            for (Object v : list) collectProblems(v, required, problems);
            return;
        }
        if (!(value instanceof Map<?, ?> node)) return;
        Object kind = node.get("kind");
        String category = kind instanceof String k ? switch (k) {
            case "extStmt" -> "statement";
            case "extExpr" -> "expression";
            case "extCond" -> "condition";
            case "extEvent" -> "event";
            default -> null;
        } : null;
        if (category != null) {
            String id = String.valueOf(node.get("id"));
            int colon = id.indexOf(':');
            String ns = colon < 0 ? "" : id.substring(0, colon);
            if (BUILTIN_NAMESPACE.equals(ns)) {
                Registration reg = byNamespace.get(ns);
                if (reg == null || !reg.declares(category, nameOf(id))) {
                    problems.add("builtin " + category + " '" + id + "' is not provided by this engine");
                }
            } else if (!required.containsKey(ns)) {
                problems.add("'" + id + "' is used but its namespace is missing from the script's extensions record");
            } else {
                Registration reg = byNamespace.get(ns);
                if (reg != null && !reg.declares(category, nameOf(id))) {
                    problems.add("extension " + category + " '" + id + "' is not handled by "
                            + reg.owner.getName() + " " + reg.version);
                }
            }
        }
        for (Object v : node.values()) collectProblems(v, required, problems);
    }

    /** Same major version, and the registered minor.patch is at least the required one. */
    static boolean compatible(String registered, String required) {
        if (!VERSION.matcher(required).matches()) return false;
        String[] have = registered.split("\\.");
        String[] want = required.split("\\.");
        if (Integer.parseInt(have[0]) != Integer.parseInt(want[0])) return false;
        int minor = Integer.compare(Integer.parseInt(have[1]), Integer.parseInt(want[1]));
        if (minor != 0) return minor > 0;
        return Integer.parseInt(have[2]) >= Integer.parseInt(want[2]);
    }

    private final class Registration implements Extension {
        final Plugin owner;
        final String namespace;
        final String version;
        final Map<String, StatementHandler> statements = new HashMap<>();
        final Map<String, ExpressionHandler> expressions = new HashMap<>();
        final Map<String, ConditionHandler> conditions = new HashMap<>();
        final java.util.Set<String> events = new java.util.HashSet<>();
        final List<Runnable> loadListeners = new java.util.concurrent.CopyOnWriteArrayList<>();

        Registration(Plugin owner, String namespace, String version) {
            this.owner = owner;
            this.namespace = namespace;
            this.version = version;
        }

        boolean declares(String category, String name) {
            return switch (category) {
                case "statement" -> statements.containsKey(name);
                case "expression" -> expressions.containsKey(name);
                case "condition" -> conditions.containsKey(name);
                default -> events.contains(name);
            };
        }

        private String checkName(String name) {
            if (name == null || !NAME.matcher(name).matches()) {
                throw new IllegalArgumentException("invalid extension construct name: " + name);
            }
            if (statements.containsKey(name) || expressions.containsKey(name)
                    || conditions.containsKey(name) || events.contains(name)) {
                throw new IllegalArgumentException(namespace + ":" + name + " is already declared");
            }
            return name;
        }

        @Override
        public String namespace() {
            return namespace;
        }

        @Override
        public String version() {
            return version;
        }

        @Override
        public Extension statement(String name, StatementHandler handler) {
            synchronized (Extensions.this) {
                statements.put(checkName(name), java.util.Objects.requireNonNull(handler));
            }
            return this;
        }

        @Override
        public Extension expression(String name, ExpressionHandler handler) {
            synchronized (Extensions.this) {
                expressions.put(checkName(name), java.util.Objects.requireNonNull(handler));
            }
            return this;
        }

        @Override
        public Extension condition(String name, ConditionHandler handler) {
            synchronized (Extensions.this) {
                conditions.put(checkName(name), java.util.Objects.requireNonNull(handler));
            }
            return this;
        }

        @Override
        public Extension event(String name) {
            synchronized (Extensions.this) {
                events.add(checkName(name));
            }
            return this;
        }

        @Override
        public int fire(String name, Player player, Map<String, Object> values,
                Predicate<Map<String, Object>> argsMatch) {
            return run(name, player, values, argsMatch, null);
        }

        @Override
        public Map<String, Object> fireForResults(String name, Player player, Map<String, Object> values,
                Predicate<Map<String, Object>> argsMatch) {
            Map<String, Object> results = new java.util.LinkedHashMap<>();
            run(name, player, values, argsMatch, results);
            return results;
        }

        private int run(String name, Player player, Map<String, Object> values,
                Predicate<Map<String, Object>> argsMatch, Map<String, Object> results) {
            if (!events.contains(name)) {
                throw new IllegalArgumentException(namespace + ":" + name + " is not a declared event");
            }
            if (!org.bukkit.Bukkit.isPrimaryThread()) {
                throw new IllegalStateException("extension events must be fired on the main thread");
            }
            synchronized (Extensions.this) {
                if (byNamespace.get(namespace) != this) return 0;
            }
            Firer f = firer;
            if (f == null) return 0;
            return f.fire(namespace + ":" + name, player, values == null ? Map.of() : values,
                    argsMatch == null ? args -> true : argsMatch, results);
        }

        @Override
        public List<Map<String, Object>> handlerArgs(String name) {
            if (!events.contains(name)) {
                throw new IllegalArgumentException(namespace + ":" + name + " is not a declared event");
            }
            Firer f = firer;
            return f == null ? List.of() : f.handlerArgs(namespace + ":" + name);
        }

        @Override
        public Extension onScriptsLoaded(Runnable listener) {
            loadListeners.add(java.util.Objects.requireNonNull(listener));
            return this;
        }

        @Override
        public void unregister() {
            synchronized (Extensions.this) {
                byNamespace.remove(namespace, this);
            }
        }
    }
}
