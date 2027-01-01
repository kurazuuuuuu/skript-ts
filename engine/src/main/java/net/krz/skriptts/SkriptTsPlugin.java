package net.krz.skriptts;

import org.bukkit.Bukkit;
import org.bukkit.OfflinePlayer;
import org.bukkit.command.Command;
import org.bukkit.command.CommandMap;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.server.PluginDisableEvent;
import org.bukkit.plugin.Plugin;
import org.bukkit.plugin.ServicePriority;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.scheduler.BukkitTask;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

/**
 * skript-ts engine plugin: loads IR programs (`.ir.json`, produced by
 * the TypeScript build) from `plugins/skript-ts/scripts/` and executes
 * them directly on Paper. The Skript plugin is not involved.
 *
 * Load summary lines are part of the verify contract with the CLI:
 *   Loaded N script(s), M top-level structure(s)
 * and per-file failures are logged as "Failed to load <file>: ...".
 */
public final class SkriptTsPlugin extends JavaPlugin implements Listener {

    private Variables variables;
    private ExecutorService variablesWriter;
    private Engine engine;
    private Extensions extensions;
    private PluginApis pluginApis;
    private net.krz.skriptts.api.Extension builtins;
    private WebSockets websockets;
    private Urls urls;
    private Cloudflare cloudflare;
    private Timers timers;
    private Placeholders placeholders;
    private Database database;
    // Fully qualified: this class imports java.nio.file.Files for
    // script loading, which shadows the engine's own Files helper.
    private net.krz.skriptts.Files files;
    private final List<Command> registeredCommands = new ArrayList<>();
    // Repeating scheduler tasks of the loaded program's periodical
    // triggers (phase 18); replaced wholesale on every (re)load.
    private final List<BukkitTask> periodicalTasks = new ArrayList<>();
    // Watch-trigger polling task (phase 25): watches the data folder
    // for a `reload.request` marker file written by the CLI's watch
    // loop after it deploys new IR, and answers with `reload.status`.
    private BukkitTask reloadPollTask;
    private WorldMigrations worldMigrations;

    /**
     * Carry name-keyed variable entries over to UUID keys after
     * the store loads (UUID keying is the default). The name →
     * UUID map comes from the server's own offline-player records
     * and only keeps names that belong to exactly one UUID: a
     * name that changed hands is ambiguous in the old store
     * format, so its entries are left name-keyed rather than
     * handed to the wrong player. Unresolvable names likewise
     * stay untouched. Nothing is deleted; the outcome is logged.
     */
    private void migrateVariableKeysToUuid() {
        Map<String, String> nameToUuid = new HashMap<>();
        Set<String> ambiguous = new HashSet<>();
        for (OfflinePlayer offline : getServer().getOfflinePlayers()) {
            String name = offline.getName();
            if (name == null) continue;
            String key = name.toLowerCase(Locale.ROOT);
            String uuid = offline.getUniqueId().toString();
            if (ambiguous.contains(key)) continue;
            String previous = nameToUuid.putIfAbsent(key, uuid);
            if (previous != null && !previous.equals(uuid)) {
                nameToUuid.remove(key);
                ambiguous.add(key);
            }
        }
        int[] result = variables.migratePlayerNameKeys(nameToUuid);
        if (result[0] > 0 || result[1] > 0 || !ambiguous.isEmpty()) {
            // Per-category counts (feedback B6-2): the candidate
            // total is split into what moved and what stayed, and
            // the moved count is labelled with what it contains —
            // the store format cannot separate player-value-derived
            // keys from plain string keys that spell a player name,
            // so both migrate together (see Variables).
            getLogger().info("skript-ts: variable key migration (player name -> UUID): examined "
                    + result[2] + " name-matched entries; moved "
                    + result[0] + " entries to UUID keys (index segment matched a known player"
                    + " name — player-value-derived keys and plain string keys that spell a"
                    + " player name are indistinguishable in the store format and migrate"
                    + " together); " + result[1]
                    + " left name-keyed (a UUID entry already exists); "
                    + ambiguous.size() + " player name(s) shared by more than one UUID left unmapped."
                    + " Entries whose player could not be resolved stay name-keyed and remain"
                    + " reachable with variables.playerKeysUseUuid=false.");
        }
    }

    @Override
    public void onEnable() {
        Path dataDir = getDataFolder().toPath();
        // config.json is read once, up front: the variables
        // section decides the variable key form before the store
        // loads and migrates, and the http section feeds the
        // client setup further down.
        Map<?, ?> configMap = null;
        Path configPath = dataDir.resolve("config.json");
        if (Files.exists(configPath)) {
            try {
                Object parsed = Json.parse(Files.readString(configPath, StandardCharsets.UTF_8));
                if (parsed instanceof Map<?, ?> map) configMap = map;
            } catch (Exception e) {
                getLogger().warning("skript-ts: could not read config.json: " + e.getMessage());
            }
        }
        // Player variable keys use UUIDs by default (a rename
        // keeps the player's data). variables.playerKeysUseUuid=
        // false in config.json selects the legacy name form.
        boolean playerKeysUseUuid = true;
        if (configMap != null
                && configMap.get("variables") instanceof Map<?, ?> variablesConfig
                && variablesConfig.get("playerKeysUseUuid") instanceof Boolean useUuid) {
            playerKeysUseUuid = useUuid;
        }
        boolean allowPrivateAddresses = false;
        if (configMap != null
                && configMap.get("http") instanceof Map<?, ?> httpConfig
                && httpConfig.get("allowPrivateAddresses") instanceof Boolean allow) {
            allowPrivateAddresses = allow;
        }
        // R2 monthly quota breakwater (CF-3): the persistent
        // counter's class limits, defaulting to 10% of the R2 free
        // tier (1M Class A / 10M Class B operations a month).
        long r2ClassALimit = 100_000L;
        long r2ClassBLimit = 1_000_000L;
        if (configMap != null
                && configMap.get("cloudflare") instanceof Map<?, ?> cfConfig) {
            if (cfConfig.get("r2MonthlyClassALimit") instanceof Number limitA) {
                r2ClassALimit = Math.max(0L, limitA.longValue());
            }
            if (cfConfig.get("r2MonthlyClassBLimit") instanceof Number limitB) {
                r2ClassBLimit = Math.max(0L, limitB.longValue());
            }
        }
        // One write at a time, off the server thread (see
        // Variables): mutations coalesce into a save on the next
        // server tick, and onDisable saves whatever is still pending.
        variablesWriter = Executors.newSingleThreadExecutor(
                Thread.ofPlatform().daemon().name("skript-ts variables").factory());
        variables = new Variables(dataDir.resolve("variables.json"), getLogger(),
                task -> getServer().getScheduler().runTask(this, task), variablesWriter);
        variables.load();
        if (playerKeysUseUuid) {
            migrateVariableKeysToUuid();
        } else {
            getLogger().info("skript-ts: variables.playerKeysUseUuid is false in config.json —"
                    + " player variable keys use player NAMES (legacy form)."
                    + " A player who renames will not reach data stored under their old name.");
        }
        engine = new Engine(variables, getLogger());
        engine.setPlayerKeysUseUuid(playerKeysUseUuid);
        // Extension API (docs/extensions.md): other plugins look the
        // registry up through the ServicesManager and register their
        // handlers in their own onEnable.
        extensions = new Extensions(getLogger());
        extensions.setFirer(new Extensions.Firer() {
            @Override
            public int fire(String id, Player player, Map<String, Object> values,
                    java.util.function.Predicate<Map<String, Object>> argsMatch, Map<String, Object> results) {
                return engine.fireExtensionEvent(id, player, values, argsMatch, results);
            }

            @Override
            public java.util.List<Map<String, Object>> handlerArgs(String id) {
                return engine.extensionHandlerArgs(id);
            }
        });
        engine.setExtensions(extensions);
        getServer().getServicesManager().register(
                net.krz.skriptts.api.SkriptTsApi.class, extensions, this, ServicePriority.Normal);
        pluginApis = new PluginApis(this, extensions, new PluginApis.Host() {
            @Override
            public Plugin plugin(String name) {
                Plugin plugin = getServer().getPluginManager().getPlugin(name);
                return plugin != null && plugin.isEnabled() ? plugin : null;
            }

            @Override
            public Object service(Class<?> type) {
                return getServer().getServicesManager().load(type);
            }
        }, getLogger());
        // The builtin slices that run on the extension mechanism
        // (namespace "skript-ts") register onto this one handle.
        builtins = extensions.registerBuiltins(this, "builtin");
        engine.registerBuiltins(builtins);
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
                getLogger().warning("websocket '" + id + "' error: " + message);
            }
        }, getLogger());
        registerMundoBuiltins();
        // HTTP client (phase 26): config.json's http section (read
        // at the top of onEnable) may opt in to private / loopback
        // targets (for trusted local services only).
        if (allowPrivateAddresses) {
            getLogger().warning("skript-ts: WARNING http.allowPrivateAddresses is ON in config.json — private/loopback HTTP targets and all ports are allowed. Do not use this setting on a production server.");
        }
        urls = new Urls(result -> getServer().getScheduler().runTask(this, () -> fireHttpEvent(result)),
                dataDir.resolve("files"), allowPrivateAddresses, getLogger());
        registerConnectorBuiltins();
        // Cloudflare client (M4 CF-1): the destination is fixed to
        // api.cloudflare.com; SKRIPTTS_CF_API_BASE_URL overrides it
        // so verification can run against a local stub — never set
        // it on a production server.
        String cfBaseUrl = System.getenv("SKRIPTTS_CF_API_BASE_URL");
        if (cfBaseUrl != null && !cfBaseUrl.isBlank()) {
            getLogger().warning("skript-ts: WARNING SKRIPTTS_CF_API_BASE_URL is set — Cloudflare API traffic goes to that base URL instead of api.cloudflare.com. This override exists for verification stubs only; do not set it on a production server.");
        }
        // R2 endpoint overrides (CF-3) are per-handle environment
        // variables; warn loudly for every one that is set, like
        // the CF-1 base-URL override above.
        for (String name : System.getenv().keySet()) {
            if (name.startsWith("SKRIPTTS_CF_") && name.endsWith("_R2_ENDPOINT")) {
                getLogger().warning("skript-ts: WARNING " + name + " is set — R2 traffic for that handle goes to that endpoint (path-style) instead of <account>.r2.cloudflarestorage.com. This override exists for verification stubs only; do not set it on a production server.");
            }
        }
        cloudflare = new Cloudflare(
                result -> getServer().getScheduler().runTask(this, () -> completeCf(result)),
                dataDir, r2ClassALimit, r2ClassBLimit, getLogger());
        registerCloudflareBuiltins();
        timers = new Timers(this, new Timers.Events() {
            @Override
            public void onTick(String id, double timeLeft) {
                fireTimerEvent("timerTick", id);
            }

            @Override
            public void onComplete(String id) {
                fireTimerEvent("timerComplete", id);
            }
        }, getLogger());
        registerTimerBuiltins();
        // ChoicesFeature fires the event.
        builtins.event("choice").expression("choiceKey", call -> call.eventValue("choiceKey"));
        timers.start();
        // The wait statement's continuations run on the main thread
        // through the Bukkit scheduler (phase 12).
        engine.setDelayHost((ticks, task) ->
                getServer().getScheduler().runTaskLater(this, task, ticks));
        // PlaceholderAPI is an optional external plugin (softdepend).
        // The bridge class is the only one touching its API, and it
        // is instantiated only when the plugin is actually present,
        // so a server without PlaceholderAPI runs the engine
        // unchanged (placeholder expressions yield no value and
        // request events never fire).
        if (getServer().getPluginManager().getPlugin("PlaceholderAPI") != null) {
            try {
                placeholders = new Placeholders(this, this::handlePlaceholderRequest, getLogger());
                getLogger().info("skript-ts: PlaceholderAPI bridge active");
            } catch (NoClassDefFoundError e) {
                placeholders = null;
                getLogger().warning("skript-ts: PlaceholderAPI is present but its API could not be linked; placeholder features are inactive");
            }
        }
        registerErsatzBuiltins();
        database = new Database(variables, dataDir, getLogger());
        registerDatabaseBuiltins();
        files = new net.krz.skriptts.Files(dataDir.resolve("files"), getLogger());
        registerFileBuiltins();
        // The first load waits for the first server tick, after every
        // plugin (extension plugins included) has been enabled, so
        // their registrations are in place when scripts are checked.
        getServer().getScheduler().runTask(this, () -> loadScripts());
        getServer().getPluginManager().registerEvents(this, this);
        for (Listener listener : engine.listeners()) getServer().getPluginManager().registerEvents(listener, this);
        // Watch trigger (phase 25): poll for the CLI watch loop's
        // reload.request marker every 10 ticks (0.5 s). The marker is
        // written only after a deploy completes, so a poll can never
        // observe a half-copied script set.
        reloadPollTask = getServer().getScheduler().runTaskTimer(this, this::pollReloadRequest, 10L, 10L);
        worldMigrations = new WorldMigrations(this, engine.chunkHolds);
        getLogger().info("skript-ts engine enabled");
    }

    @EventHandler
    public void onPluginDisable(PluginDisableEvent event) {
        if (extensions == null || event.getPlugin() == this) return;
        extensions.unregisterAll(event.getPlugin());
        pluginApis.pluginDisabled(event.getPlugin());
    }

    @Override
    public void onDisable() {
        // Each on its own: whatever fails, the variables are saved.
        stop("unregisterServices", () -> getServer().getServicesManager().unregisterAll(this));
        if (reloadPollTask != null) stop("reloadPollTask.cancel", reloadPollTask::cancel);
        reloadPollTask = null;
        if (worldMigrations != null) stop("WorldMigrations.shutdown", worldMigrations::shutdown);
        stop("cancelPeriodicals", this::cancelPeriodicals);
        if (engine != null) engine.programEnds();
        stop("unregisterScriptCommands", this::unregisterScriptCommands);
        if (engine != null) stop("clearGuiRegistries", engine::clearGuiRegistries);
        if (placeholders != null) stop("Placeholders.shutdown", placeholders::shutdown);
        if (timers != null) stop("Timers.shutdown", timers::shutdown);
        if (urls != null) stop("Urls.shutdown", urls::shutdown);
        if (cloudflare != null) stop("Cloudflare.shutdown", cloudflare::shutdown);
        if (websockets != null) stop("WebSockets.closeAll", websockets::closeAll);
        if (variables != null) stop("Variables.save", variables::save);
        if (variablesWriter != null) stop("variablesWriter.shutdown", variablesWriter::shutdown);
    }

    private void stop(String name, Runnable step) {
        Engine.attempt(getLogger(), name, step);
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
            return getServer().getScheduler()
                    .callSyncMethod(this, () -> firePlaceholderRequest(prefix, identifier, player))
                    .get(2, TimeUnit.SECONDS);
        } catch (Exception e) {
            getLogger().warning("skript-ts: placeholder request for prefix '" + prefix + "' could not be served: " + e.getMessage());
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
        Object result = builtins.fireForResults("placeholderRequest", player, values,
                args -> args.get("prefixes") instanceof java.util.List<?> list && list.contains(prefix))
                .get("placeholderResult");
        return result == null ? null : String.valueOf(result);
    }

    /**
     * The Ersatz-slice builtins (phase 10) on the extension
     * mechanism. PlaceholderAPI stays an optional external plugin:
     * without it the value expression yields no value and requests
     * never arrive, but scripts using the slice still load. The
     * expansions registered with PAPI follow the prefixes of the
     * loaded handlers, re-read after every load.
     */
    private void registerErsatzBuiltins() {
        builtins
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
                    java.util.Set<String> prefixes = new java.util.LinkedHashSet<>();
                    for (Map<String, Object> args : builtins.handlerArgs("placeholderRequest")) {
                        if (args.get("prefixes") instanceof java.util.List<?> list) {
                            for (Object p : list) {
                                if (p instanceof String s && !s.isBlank()) prefixes.add(s);
                            }
                        }
                    }
                    placeholders.sync(prefixes);
                });
    }

    /**
     * Timer callbacks arrive on the server main thread (the manager is
     * driven by the Bukkit scheduler), so unlike websocket events they
     * need no thread hop before running script bodies.
     */
    private void fireTimerEvent(String event, String id) {
        if (builtins != null) builtins.fire(event, null, Map.of("timerId", id), args -> true);
    }

    /**
     * The SharpSK-slice timers (phase 7) as builtin extension
     * constructs (namespace "skript-ts", the same ids the TypeScript
     * builders emit): statements command the manager, the tick and
     * complete events carry the timer name as the "timerId" event
     * value. Event values are keyed per event, so one event's
     * accessors read nothing inside another event's body.
     */
    private void registerTimerBuiltins() {
        builtins
                .statement("timerCreate", call -> {
                    Double seconds = call.number("seconds");
                    if (seconds != null) timers.create(String.valueOf(call.value("id")), seconds);
                })
                .statement("timerStop", call -> timers.stop(String.valueOf(call.value("id"))))
                .statement("timerPause", call -> timers.pause(String.valueOf(call.value("id"))))
                .statement("timerResume", call -> timers.resume(String.valueOf(call.value("id"))))
                .expression("timerId", call -> call.eventValue("timerId"))
                .expression("timerTimeLeft", call -> {
                    String name = call.text("name");
                    return name == null ? null : timers.timeLeft(name);
                })
                .condition("timerActive", call -> {
                    String name = call.text("name");
                    return name != null && timers.isActive(name);
                })
                .event("timerTick")
                .event("timerComplete");
    }

    /**
     * WebSocket callbacks arrive on IO threads; script bodies belong on
     * the main thread (same discipline as the chat handler).
     */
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
        builtins.fire("httpResponse", null, values, args -> true);
    }

    /**
     * Handle a Cloudflare completion (called by the plugin on the
     * main thread; the manager's worker threads hop through the
     * scheduler first). On success the store mapping is applied
     * BEFORE the event fires, so cfResponse handlers can read the
     * stored variables; a failed operation never touches the store
     * (the dbExecute failure contract). The script-visible error is
     * the kind only — details stay in the server log.
     */
    private void completeCf(Cloudflare.Result result) {
        if (result.ok() && result.storeVar() != null) {
            if (result.listKeys() != null) {
                applyCfListStore(result);
            } else {
                applyCfStore(result);
            }
        }
        Map<String, Object> values = new HashMap<>();
        values.put("cfId", result.id());
        if (!result.ok() && result.errorKind() != null) values.put("cfError", result.errorKind());
        if (result.signedUrl() != null) values.put("cfSignedUrl", result.signedUrl());
        if (result.r2Size() != null) values.put("cfR2Size", result.r2Size());
        // Player preservation (CF-3): the operation captured the
        // UUID of the player whose context started it, and the
        // completion restores that player as player() when they are
        // still online (the packdist flow: presign on join, then
        // sendResourcePack(player(), ...) on completion). A player
        // who logged out in the meantime restores to no player.
        Player originator = result.playerUuid() != null ? Bukkit.getPlayer(result.playerUuid()) : null;
        builtins.fire("cfResponse", originator, values, args -> true);
    }

    /**
     * The R2 List store mapping (CF-3), following the database
     * list convention: the keys become {@code <var>::1..<n>} text
     * entries in order after clearing the variable's previous
     * entries, and the variable itself holds the key count.
     */
    private void applyCfListStore(Cloudflare.Result result) {
        String storeKey = result.storeVar();
        List<String> keys = result.listKeys();
        LinkedHashMap<String, Object> cells = new LinkedHashMap<>();
        for (int i = 0; i < keys.size(); i++) {
            cells.put(storeKey + "::" + (i + 1), keys.get(i));
        }
        variables.removePrefix(storeKey + "::");
        variables.setAll(cells);
        variables.set(storeKey, (double) keys.size());
    }

    /**
     * The D1 store mapping, mirroring the JDBC result mapping in
     * {@link Database}: result rows become
     * {@code <var>::<column>::<row>} entries (rows 1-based, column
     * names lowercased like all store indices, null cells skipped)
     * after clearing the variable's previous entries, with the
     * variable itself set to the row count. A statement with
     * changes but no rows stores the affected-row count and leaves
     * any old entries alone (JDBC parity). A successful statement
     * with neither (an empty result set) clears the entries and
     * stores 0, so a previous query's rows cannot leak into this
     * read.
     */
    private void applyCfStore(Cloudflare.Result result) {
        String storeKey = result.storeVar();
        List<Map<String, Object>> rows = result.rows();
        if (rows != null && !rows.isEmpty()) {
            LinkedHashMap<String, Object> cells = new LinkedHashMap<>();
            int rowNumber = 1;
            for (Map<String, Object> row : rows) {
                for (Map.Entry<String, Object> cell : row.entrySet()) {
                    Object value = cfCellValue(cell.getValue());
                    if (value != null) {
                        cells.put(storeKey + "::" + cell.getKey().toLowerCase(Locale.ROOT) + "::" + rowNumber, value);
                    }
                }
                rowNumber++;
            }
            variables.removePrefix(storeKey + "::");
            variables.setAll(cells);
            variables.set(storeKey, (double) rows.size());
        } else if (result.changes() > 0) {
            variables.set(storeKey, result.changes());
        } else {
            variables.removePrefix(storeKey + "::");
            variables.set(storeKey, 0.0);
        }
    }

    /** A D1 cell as a store value: scalars keep their type; nested JSON is stored in its JSON text form. */
    private static Object cfCellValue(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Number number) {
            return Double.valueOf(number.doubleValue());
        }
        if (value instanceof String || value instanceof Boolean) {
            return value;
        }
        return Json.write(value);
    }

    /**
     * The Cloudflare D1 / R2 builtins (M4 CF-1, CF-3) on the
     * extension mechanism. Every operation carries the UUID of the
     * player whose context started it, so completeCf can restore
     * player() in the cfResponse event.
     */
    private void registerCloudflareBuiltins() {
        builtins
                .statement("cfD1Query", call -> {
                    net.krz.skriptts.api.Template sql = call.template("sql");
                    net.krz.skriptts.api.VariableRef store = call.variable("store");
                    cloudflare.d1Query(literal(call, "id"), literal(call, "handle"), sql.join("?"),
                            new ArrayList<>(sql.values()), store == null ? null : store.name(),
                            timeoutOf(call), originOf(call));
                })
                .statement("cfR2Put", call -> cloudflare.r2Put(literal(call, "id"), literal(call, "handle"),
                        call.text("bucket"), call.text("key"), call.text("path"), timeoutOf(call), originOf(call)))
                .statement("cfR2Get", call -> cloudflare.r2Get(literal(call, "id"), literal(call, "handle"),
                        call.text("bucket"), call.text("key"), call.text("path"), timeoutOf(call), originOf(call)))
                .statement("cfR2Head", call -> cloudflare.r2Head(literal(call, "id"), literal(call, "handle"),
                        call.text("bucket"), call.text("key"), timeoutOf(call), originOf(call)))
                .statement("cfR2Delete", call -> cloudflare.r2Delete(literal(call, "id"), literal(call, "handle"),
                        call.text("bucket"), call.text("key"), timeoutOf(call), originOf(call)))
                .statement("cfR2List", call -> {
                    net.krz.skriptts.api.VariableRef store = call.variable("store");
                    cloudflare.r2List(literal(call, "id"), literal(call, "handle"), call.text("bucket"),
                            call.has("prefix") ? call.text("prefix") : null,
                            store == null ? null : store.name(), timeoutOf(call), originOf(call));
                })
                .statement("cfR2Presign", call -> {
                    Double ttl = call.number("ttlSeconds");
                    cloudflare.r2Presign(literal(call, "id"), literal(call, "handle"), call.text("bucket"),
                            call.text("key"), ttl != null ? ttl : 3600.0, originOf(call));
                })
                .expression("cfId", call -> call.eventValue("cfId"))
                .expression("cfError", call -> call.eventValue("cfError"))
                .expression("cfSignedUrl", call -> call.eventValue("cfSignedUrl"))
                .expression("cfR2Size", call -> call.eventValue("cfR2Size"))
                .condition("cfOk", call -> call.eventValue("cfId") != null && call.eventValue("cfError") == null)
                .event("cfResponse");
    }

    /** A literal argument as text. */
    private static String literal(net.krz.skriptts.api.Call call, String arg) {
        Object value = call.value(arg);
        return value == null ? null : String.valueOf(value);
    }

    /** The UUID of the player in whose context a statement runs, or null outside player contexts. */
    private static java.util.UUID originOf(net.krz.skriptts.api.Call call) {
        Player origin = call.eventPlayer();
        return origin != null ? origin.getUniqueId() : null;
    }

    /**
     * The phase-26 connectors on the extension mechanism: HTTP
     * fetch / download (completions come back through fireHttpEvent
     * as event values) and env(), a JVM-start environment variable.
     */
    private void registerConnectorBuiltins() {
        builtins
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

    /** An http statement's timeout: the literal timeoutSeconds when given, otherwise 15 seconds. */
    private static double timeoutOf(net.krz.skriptts.api.Call call) {
        Double seconds = call.number("timeoutSeconds");
        return seconds != null ? seconds : 15.0;
    }

    /**
     * WebSocket events arrive on the client's threads: hop to the
     * main thread, then fire the builtin event with the connection
     * id (and, for messages, the received text) as event values.
     */
    private void fireWsEvent(String event, String id, String text) {
        getServer().getScheduler().runTask(this, () -> {
            Map<String, Object> values = new HashMap<>();
            values.put("wsId", id);
            if (text != null) values.put("wsText", text);
            builtins.fire(event, null, values, args -> true);
        });
    }

    /**
     * The skUtilities-slice builtins (phase 9) on the extension
     * mechanism: the text file core under the engine's files root
     * (see Files, which refuses escaping paths and logs failures).
     */
    private void registerFileBuiltins() {
        builtins
                .statement("fileCreate", call -> files.createFile(call.text("path")))
                .statement("dirCreate", call -> files.createDirectory(call.text("path")))
                .statement("fileDelete", call -> files.delete(call.text("path")))
                .statement("fileWrite", call -> files.write(call.text("path"), call.text("text")))
                .statement("fileAppend", call -> files.appendLine(call.text("path"), call.text("text")))
                .expression("fileContents", call -> {
                    String path = call.text("path");
                    return path == null ? null : files.contents(path);
                })
                .expression("fileLine", call -> {
                    String path = call.text("path");
                    Double line = call.number("line");
                    return path == null || line == null ? null : files.line(path, line);
                })
                .expression("fileLineCount", call -> {
                    String path = call.text("path");
                    return path == null ? null : files.lineCount(path);
                })
                .condition("fileExists", call -> {
                    String path = call.text("path");
                    return path != null && files.exists(path);
                });
    }

    /**
     * The skript-db-slice builtins (phase 8) on the extension
     * mechanism. The query is a template: its literal text is the
     * author's SQL and every expression in it is bound as a ?
     * parameter, never inlined. The optional store variable receives
     * the result rows (see Database#execute).
     */
    private void registerDatabaseBuiltins() {
        builtins
                .statement("dbExecute", call -> {
                    if (!(call.value("datasource") instanceof Database.DataSource source)) {
                        getLogger().warning("skript-ts: dbExecute target is not a data source");
                        return;
                    }
                    net.krz.skriptts.api.Template query = call.template("query");
                    net.krz.skriptts.api.VariableRef store = call.variable("store");
                    database.execute(source, query.join("?"), new ArrayList<>(query.values()),
                            store == null ? null : store.name());
                })
                .expression("dataSource", call -> {
                    String url = call.text("url");
                    if (url == null) return null;
                    try {
                        return database.parseDataSource(url);
                    } catch (IllegalArgumentException e) {
                        getLogger().warning("skript-ts: " + e.getMessage());
                        return null;
                    }
                })
                .expression("dbLastError", call -> database.lastError());
    }

    /**
     * The MundoSK-slice builtins (phase 6) on the extension
     * mechanism: WebSocket client connections (commands go to the
     * connection manager; open / message / close come back through
     * fireWsEvent).
     */
    private void registerMundoBuiltins() {
        builtins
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
        WorldBorders.register(builtins);
    }

    /** Control command from plugin.yml: `/skript-ts reload` re-reads the IR scripts folder. */
    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (args.length >= 1 && args[0].equalsIgnoreCase("reload")) {
            loadScripts();
            sender.sendMessage("skript-ts: scripts reloaded");
            return true;
        }
        sender.sendMessage("usage: /skript-ts reload");
        return true;
    }

    // ------------------------------------------------------------------
    // Script loading
    // ------------------------------------------------------------------

    /**
     * Outcome of one script-load pass. {@code failedFiles} holds the
     * failed scripts' identifiers — paths relative to the scripts
     * folder with '/' separators (the plain file name for top-level
     * files, matching the historical log lines).
     */
    record LoadResult(int scripts, int structures, List<String> failedFiles, List<String> failedHooks) {
    }

    synchronized LoadResult loadScripts() {
        // A reload replaces the program; timers created by the old
        // program would fire into handlers that may no longer exist,
        // so they are dropped (documented phase 7 semantics).
        if (timers != null) timers.clearAll();
        List<String> failedHooks = engine.programEnds();
        pluginApis.clear();
        Path dir = getDataFolder().toPath().resolve("scripts");
        List<Map<String, Object>> tops = new ArrayList<>();
        List<String> failedFiles = new ArrayList<>();
        int scripts = 0;
        int structures = 0;
        try {
            Files.createDirectories(dir);
            List<Path> files;
            // Recursive discovery (phase 25): the build/deploy side
            // lays scripts out by their source-relative path, so the
            // loader walks subfolders too. Sorted by the relative
            // identifier for a deterministic load order.
            try (Stream<Path> stream = Files.walk(dir)) {
                files = stream
                        .filter(Files::isRegularFile)
                        .filter(p -> p.getFileName().toString().endsWith(".ir.json"))
                        .sorted(Comparator.comparing(p -> relativeScriptId(dir, p)))
                        .toList();
            }
            // Parse every file first, then flatten in declared
            // load order (feedback B4): a script's IR root may
            // carry "loadOrder" (ascending; undeclared = 0),
            // with the relative path as the tie-breaker — the
            // pre-B4 deterministic order. Handler order for
            // same-priority events, duplicate definitions and
            // periodical scheduling all follow this sequence.
            record ParsedScript(String name, double loadOrder, List<?> body) {}
            List<ParsedScript> parsedScripts = new ArrayList<>();
            // The same few names make up most of every script.
            Map<String, String> sharedTexts = new HashMap<>();
            for (Path file : files) {
                String name = relativeScriptId(dir, file);
                try {
                    Object parsed = Json.parse(Files.readString(file, StandardCharsets.UTF_8), sharedTexts);
                    if (!(parsed instanceof Map<?, ?> root) || !"script".equals(root.get("kind"))) {
                        throw new IllegalArgumentException("root node is not a script");
                    }
                    Object body = root.get("body");
                    if (!(body instanceof List<?> bodyList)) {
                        throw new IllegalArgumentException("script body is not a list");
                    }
                    // Extensions (docs/extensions.md): a script whose
                    // extensions are not all served by a registered
                    // plugin is refused as a whole, instead of
                    // running with statements that do nothing.
                    PluginApis.Checkpoint checkpoint = pluginApis.begin();
                    String refusal = pluginApis.declare(root, checkpoint);
                    if (refusal == null) refusal = extensions.checkScript(root);
                    if (refusal != null) {
                        // The refused script's plugin APIs go too, so
                        // they cannot refuse a later script for
                        // contradicting one that never loaded.
                        pluginApis.rollback(checkpoint);
                        throw new IllegalArgumentException(refusal);
                    }
                    Object order = root.get("loadOrder");
                    double loadOrder = order instanceof Number num ? num.doubleValue() : 0;
                    parsedScripts.add(new ParsedScript(name, loadOrder, bodyList));
                    scripts++;
                } catch (Exception e) {
                    getLogger().severe("Failed to load " + name + ": " + e.getMessage());
                    failedFiles.add(name);
                }
            }
            parsedScripts.sort(
                    Comparator.comparingDouble(ParsedScript::loadOrder).thenComparing(ParsedScript::name));
            for (ParsedScript parsedScript : parsedScripts) {
                for (Object top : parsedScript.body()) {
                    if (top instanceof Map<?, ?>) {
                        @SuppressWarnings("unchecked")
                        Map<String, Object> topNode = (Map<String, Object>) top;
                        tops.add(topNode);
                        structures++;
                    }
                }
            }
        } catch (IOException e) {
            getLogger().severe("Failed to read scripts folder " + dir + ": " + e.getMessage());
        }
        engine.setProgram(tops);
        engine.setPackIndex(loadPackIndex());
        reschedulePeriodicals();
        // Extensions re-read the new program (the placeholder
        // expansions follow it this way: prefixes the new program no
        // longer serves are unregistered).
        extensions.scriptsLoaded();
        reregisterScriptCommands(tops);
        getLogger().info("Loaded " + scripts + " script(s), " + structures + " top-level structure(s)");
        engine.runLoadHandlers(); // last: the functions, variables and commands are in place
        return new LoadResult(scripts, structures, failedFiles, failedHooks);
    }

    /** A script file's identifier: its path relative to the scripts folder, '/'-separated on every OS. */
    private static String relativeScriptId(Path scriptsDir, Path file) {
        return scriptsDir.relativize(file).toString().replace('\\', '/');
    }

    // ------------------------------------------------------------------
    // Resource packs (RP-3): the deployed-pack index
    // ------------------------------------------------------------------

    /**
     * Index the pack manifests deployed under
     * `plugins/skript-ts/packs/` (namespace → sha1 / required). A
     * manifest that cannot be read or lacks its sha1 disables only
     * that pack (a warning is logged); the rest still index.
     */
    private Map<String, Engine.PackEntry> loadPackIndex() {
        Path packsDir = getDataFolder().toPath().resolve("packs");
        Map<String, Engine.PackEntry> index = new HashMap<>();
        if (!Files.isDirectory(packsDir)) {
            return index;
        }
        try (Stream<Path> stream = Files.list(packsDir)) {
            for (Path file : stream
                    .filter(p -> p.getFileName().toString().endsWith(".resourcepack.json"))
                    .toList()) {
                try {
                    Object parsed = Json.parse(Files.readString(file, StandardCharsets.UTF_8));
                    if (!(parsed instanceof Map<?, ?> manifest)) {
                        throw new IllegalArgumentException("manifest is not an object");
                    }
                    String namespace = manifest.get("namespace") instanceof String ns ? ns : null;
                    String sha1 = manifest.get("sha1") instanceof String sh ? sh : null;
                    if (namespace == null || sha1 == null) {
                        throw new IllegalArgumentException("manifest lacks namespace or sha1");
                    }
                    boolean required = Boolean.TRUE.equals(manifest.get("required"));
                    index.put(namespace, new Engine.PackEntry(sha1, required));
                } catch (Exception e) {
                    getLogger().warning("skript-ts: resource pack manifest " + file.getFileName()
                            + " could not be indexed (" + e.getMessage() + "); that pack is disabled");
                }
            }
        } catch (IOException e) {
            getLogger().warning("skript-ts: could not list the packs folder: " + e.getMessage());
        }
        return index;
    }

    // ------------------------------------------------------------------
    // Watch trigger (phase 25): marker-file reload requests.
    //
    // The CLI watch loop deploys new IR into the scripts folder and
    // only then writes `reload.request` ({"buildId": "..."}) into
    // the data folder root. The poll task picks the marker up, runs
    // the same loadScripts() as `/skript-ts reload`, and answers
    // with `reload.status`, written atomically (temp file + rename)
    // so the CLI never reads a half-written status. Because the
    // marker lands after the deploy completes, the load can never
    // observe a partially copied script set — the structural
    // advantage over watching the scripts folder itself.
    // ------------------------------------------------------------------

    private Path reloadRequestPath() {
        return getDataFolder().toPath().resolve("reload.request");
    }

    private Path reloadStatusPath() {
        return getDataFolder().toPath().resolve("reload.status");
    }

    /** One poll cycle; runs on the main thread via the scheduler and never throws. */
    private void pollReloadRequest() {
        Path request = reloadRequestPath();
        if (!Files.exists(request)) return;
        try {
            String buildId = "";
            try {
                Object parsed = Json.parse(Files.readString(request, StandardCharsets.UTF_8));
                if (parsed instanceof Map<?, ?> map && map.get("buildId") instanceof String id) {
                    buildId = id;
                }
            } catch (Exception e) {
                getLogger().warning("skript-ts: ignoring malformed reload.request: " + e.getMessage());
            }
            // Delete BEFORE loading: a request written while this
            // load runs must survive and trigger the next cycle.
            Files.deleteIfExists(request);
            LoadResult result = loadScripts();
            writeReloadStatus(buildId, result);
        } catch (Exception e) {
            getLogger().warning("skript-ts: reload request handling failed: " + e.getMessage());
        }
    }

    private void writeReloadStatus(String buildId, LoadResult result) {
        Map<String, Object> status = new LinkedHashMap<>();
        status.put("buildId", buildId);
        status.put("ok", result.failedFiles().isEmpty() && result.failedHooks().isEmpty());
        status.put("scripts", result.scripts());
        status.put("structures", result.structures());
        status.put("failed", result.failedFiles());
        status.put("failedHooks", result.failedHooks());
        status.put("completedAt", System.currentTimeMillis());
        Path statusPath = reloadStatusPath();
        Path tmp = statusPath.resolveSibling("reload.status.tmp");
        try {
            Files.writeString(tmp, Json.write(status), StandardCharsets.UTF_8);
            try {
                Files.move(tmp, statusPath, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException e) {
                // Filesystem cannot rename atomically: a plain
                // replace is the documented fallback.
                Files.move(tmp, statusPath, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException e) {
            getLogger().warning("skript-ts: failed to write reload.status: " + e.getMessage());
        }
    }

    /**
     * (Re)schedule the loaded program's periodical triggers
     * (phase 18). A reload replaces the schedule wholesale — the
     * old tasks are cancelled and each trigger's first firing
     * comes one full period after the load — mirroring the real
     * Skript, whose periodical re-anchors on reload (probed).
     * Periods are literal amounts in the IR; sub-tick periods
     * clamp to one tick.
     */
    private void reschedulePeriodicals() {
        cancelPeriodicals();
        for (Map<String, Object> top : engine.periodicals()) {
            long ticks = periodicalTicks(top);
            if (ticks <= 0) continue;
            periodicalTasks.add(getServer().getScheduler().runTaskTimer(
                    this, () -> engine.runPeriodical(top), ticks, ticks));
        }
    }

    private void cancelPeriodicals() {
        for (BukkitTask task : periodicalTasks) task.cancel();
        periodicalTasks.clear();
    }

    /** A periodical IR node's period in ticks: amount times the unit's ticks-per-unit, rounded, at least 1. */
    private static long periodicalTicks(Map<String, Object> top) {
        if (!(top.get("amount") instanceof Number amount)) return 0;
        double perUnit = switch (String.valueOf(top.get("unit"))) {
            case "seconds" -> 20.0;
            case "minutes" -> 1200.0;
            default -> 1.0; // ticks
        };
        return Math.max(1, Math.round(amount.doubleValue() * perUnit));
    }

    private void reregisterScriptCommands(List<Map<String, Object>> tops) {
        unregisterScriptCommands();
        CommandMap commandMap = getServer().getCommandMap();
        for (Map<String, Object> top : tops) {
            if (!"command".equals(top.get("kind"))) continue;
            ScriptCommand cmd = new ScriptCommand(engine, top);
            commandMap.register("skript-ts", cmd);
            registeredCommands.add(cmd);
        }
    }

    private void unregisterScriptCommands() {
        if (registeredCommands.isEmpty()) return;
        CommandMap commandMap = getServer().getCommandMap();
        Map<String, Command> known = commandMap.getKnownCommands();
        for (Command cmd : registeredCommands) {
            known.values().removeIf(v -> v == cmd);
            cmd.unregister(commandMap);
        }
        registeredCommands.clear();
    }
}
