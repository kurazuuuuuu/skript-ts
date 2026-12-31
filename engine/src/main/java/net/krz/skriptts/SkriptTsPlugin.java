package net.krz.skriptts;

import io.papermc.paper.event.player.AsyncChatEvent;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.bukkit.Bukkit;
import org.bukkit.OfflinePlayer;
import org.bukkit.command.Command;
import org.bukkit.command.CommandMap;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.entity.Projectile;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.server.PluginDisableEvent;
import org.bukkit.plugin.ServicePriority;
import org.bukkit.event.block.Action;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.entity.EntityDeathEvent;
import org.bukkit.event.entity.EntityDropItemEvent;
import org.bukkit.event.entity.EntityPickupItemEvent;
import org.bukkit.Material;
import org.bukkit.event.inventory.ClickType;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.inventory.InventoryCloseEvent;
import org.bukkit.event.inventory.InventoryDragEvent;
import org.bukkit.event.player.PlayerBedEnterEvent;
import org.bukkit.event.player.PlayerBedLeaveEvent;
import org.bukkit.event.player.PlayerDropItemEvent;
import org.bukkit.event.player.PlayerFishEvent;
import org.bukkit.event.player.PlayerInteractEntityEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerResourcePackStatusEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.event.entity.ProjectileHitEvent;
import org.bukkit.event.inventory.CraftItemEvent;
import org.bukkit.event.player.PlayerItemConsumeEvent;
import org.bukkit.event.player.PlayerRespawnEvent;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.event.inventory.FurnaceSmeltEvent;
import org.bukkit.event.player.PlayerMoveEvent;
import org.bukkit.event.player.PlayerSwapHandItemsEvent;
import org.bukkit.event.player.PlayerToggleSneakEvent;
import org.bukkit.inventory.EquipmentSlot;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.ItemStack;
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
    private Engine engine;
    private Extensions extensions;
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
        // One write per tick at most (see Variables): mutations
        // coalesce into a save on the next server tick, and
        // onDisable saves whatever is still pending.
        variables = new Variables(dataDir.resolve("variables.json"), getLogger(),
                task -> getServer().getScheduler().runTask(this, task));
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
        // The builtin slices that run on the extension mechanism
        // (namespace "skript-ts") register onto this one handle.
        builtins = extensions.registerBuiltins(this, "builtin");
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
        // Watch trigger (phase 25): poll for the CLI watch loop's
        // reload.request marker every 10 ticks (0.5 s). The marker is
        // written only after a deploy completes, so a poll can never
        // observe a half-copied script set.
        reloadPollTask = getServer().getScheduler().runTaskTimer(this, this::pollReloadRequest, 10L, 10L);
        worldMigrations = new WorldMigrations(this);
        getLogger().info("skript-ts engine enabled");
    }

    @EventHandler
    public void onPluginDisable(PluginDisableEvent event) {
        if (extensions != null && event.getPlugin() != this) extensions.unregisterAll(event.getPlugin());
    }

    @Override
    public void onDisable() {
        getServer().getServicesManager().unregisterAll(this);
        if (reloadPollTask != null) {
            reloadPollTask.cancel();
            reloadPollTask = null;
        }
        if (worldMigrations != null) worldMigrations.shutdown();
        cancelPeriodicals();
        Sidebars.clearAll();
        unregisterScriptCommands();
        if (engine != null) engine.clearGuiRegistries();
        if (placeholders != null) placeholders.shutdown();
        if (timers != null) timers.shutdown();
        if (urls != null) urls.shutdown();
        if (cloudflare != null) cloudflare.shutdown();
        if (websockets != null) websockets.closeAll();
        if (variables != null) variables.save();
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
     * fireWsEvent) and world borders.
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
                .statement("setBorderSize", call -> {
                    World world = call.world("world");
                    Double size = call.number("size");
                    if (world != null && size != null) world.getWorldBorder().setSize(size);
                })
                .statement("setBorderCenter", call -> {
                    World world = call.world("world");
                    Object center = call.value("center");
                    if (world != null && center instanceof Location loc) world.getWorldBorder().setCenter(loc);
                })
                .expression("wsText", call -> call.eventValue("wsText"))
                .expression("wsId", call -> call.eventValue("wsId"))
                .expression("borderSize", call -> {
                    World world = call.world("world");
                    return world == null ? null : world.getWorldBorder().getSize();
                })
                .expression("borderCenter", call -> {
                    World world = call.world("world");
                    return world == null ? null : world.getWorldBorder().getCenter();
                })
                .event("wsOpen")
                .event("wsMessage")
                .event("wsClose");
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
    record LoadResult(int scripts, int structures, List<String> failedFiles) {
    }

    synchronized LoadResult loadScripts() {
        // A reload replaces the program; timers created by the old
        // program would fire into handlers that may no longer exist,
        // so they are dropped (documented phase 7 semantics).
        if (timers != null) timers.clearAll();
        // Sidebars are runtime display state owned by the old
        // program's scripts; a reload drops them all (restoring
        // the main scoreboard), like the timers above.
        Sidebars.clearAll();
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
            for (Path file : files) {
                String name = relativeScriptId(dir, file);
                try {
                    Object parsed = Json.parse(Files.readString(file, StandardCharsets.UTF_8));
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
                    String refusal = extensions.checkScript(root);
                    if (refusal != null) {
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
        return new LoadResult(scripts, structures, failedFiles);
    }

    /** A script file's identifier: its path relative to the scripts folder, '/'-separated on every OS. */
    private static String relativeScriptId(Path scriptsDir, Path file) {
        return scriptsDir.relativize(file).toString().replace('\\', '/');
    }

    // ------------------------------------------------------------------
    // Resource packs (RP-3): the deployed-pack index + status event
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

    /**
     * Resource-pack status (RP-3): the client's answer to a pack
     * offer, dispatched as the engine-only resourcePackStatus
     * event with the player restored and resourcePackStatus()
     * carrying the status text (the enum name lowercased, so a
     * future status passes through unchanged in shape).
     */
    @EventHandler
    public void onPlayerResourcePackStatus(PlayerResourcePackStatusEvent event) {
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.packStatus = event.getStatus().name().toLowerCase(Locale.ROOT);
        engine.fireEvent("resourcePackStatus", ctx, false);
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
        status.put("ok", result.failedFiles().isEmpty());
        status.put("scripts", result.scripts());
        status.put("structures", result.structures());
        status.put("failed", result.failedFiles());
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

    // ------------------------------------------------------------------
    // Bukkit events -> engine events
    // ------------------------------------------------------------------

    private static Engine.Ctx baseCtx(Player player) {
        Engine.Ctx ctx = new Engine.Ctx();
        ctx.player = player;
        ctx.eventPlayer = player;
        return ctx;
    }

    @EventHandler
    public void onJoin(PlayerJoinEvent event) {
        Player player = event.getPlayer();
        // Area tracking baseline (ext-events U3): the areas a
        // player spawns inside are recorded silently — entering
        // is a transition, and there is none at join.
        areaBaseline(player);
        engine.fireEvent("join", baseCtx(player), !player.hasPlayedBefore());
    }

    @EventHandler
    public void onQuit(PlayerQuitEvent event) {
        // The sidebar is per-player runtime state; forget it
        // before the quit handlers run so a read-back inside an
        // on-quit handler already sees no sidebar.
        Sidebars.forget(event.getPlayer());
        areaTrackerClear(event.getPlayer());
        engine.fireEvent("quit", baseCtx(event.getPlayer()), false);
    }

    @EventHandler
    public void onChat(AsyncChatEvent event) {
        // Chat is async; script effects (messages, inventory, teleports)
        // belong on the main thread, so capture the plain data and hop.
        Player player = event.getPlayer();
        String message = PlainTextComponentSerializer.plainText().serialize(event.message());
        getServer().getScheduler().runTask(this, () -> {
            Engine.Ctx ctx = baseCtx(player);
            ctx.chatMessage = message;
            engine.fireEvent("chat", ctx, false);
        });
    }

    /**
     * The attacker of a by-entity damage event, in the original's
     * semantics: a projectile damager resolves to its shooter when
     * the shooter is an entity — verified live against the real
     * Skript 2.17.1 (a snow golem's snowballs and a skeleton's
     * arrows both read the shooter as the attacker, the damage
     * "by" filter matches the shooter, and a death by projectile
     * credits the shooter). A projectile from a non-entity source
     * (a dispenser) keeps the projectile itself as the attacker,
     * and any other damager stands as itself.
     */
    private static Entity resolveAttacker(Entity damager) {
        if (damager instanceof Projectile projectile
                && projectile.getShooter() instanceof Entity shooter) {
            return shooter;
        }
        return damager;
    }

    @EventHandler
    public void onDeath(EntityDeathEvent event) {
        // Generalized in phase 22: Skript's death event covers
        // EVERY living entity (the v0 listener took only player
        // deaths). PlayerDeathEvent extends EntityDeathEvent,
        // so this one handler receives both. The victim is the
        // dead entity; the attacker is the damager of its last
        // damage cause when that cause was an entity attack —
        // any entity, matching the original (verified live: a
        // zombie killed by an iron golem read attacker "iron
        // golem"; a command kill read no attacker). A projectile
        // killing blow resolves to the shooter via
        // resolveAttacker (a snow golem shot dead by a skeleton
        // read attacker "skeleton"). The event
        // is not cancellable in Bukkit, so no cancellable is
        // packed (a cancel in a handler is the established
        // no-op, as in the original). For a player victim the
        // player values are set as well, so handlers written
        // against the v0 form keep working.
        org.bukkit.entity.LivingEntity entity = event.getEntity();
        Engine.Ctx ctx = entity instanceof Player player ? baseCtx(player) : new Engine.Ctx();
        ctx.victim = entity;
        if (entity.getLastDamageCause() instanceof EntityDamageByEntityEvent byEntity) {
            ctx.attacker = resolveAttacker(byEntity.getDamager());
        }
        engine.fireEvent("death", ctx, false);
    }

    // ------------------------------------------------------------------
    // Gameplay events (phase 14): Bukkit events -> engine events.
    // Each listener packs the event's values into the context; the
    // engine reads them back through its event-value expressions,
    // and cancellation / damage rewrites land on the live Bukkit
    // event, so the vanilla outcome follows the script.
    // ------------------------------------------------------------------

    @EventHandler
    public void onBlockBreak(BlockBreakEvent event) {
        Player player = event.getPlayer();
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventBlock = event.getBlock();
        // Skript's break event-item is the broken block in item
        // form, not the tool in hand (verified live against the
        // real Skript: digging grass while holding a sword still
        // reported the block, "grass block").
        ctx.eventItem = new ItemStack(event.getBlock().getType());
        ctx.cancellable = event;
        engine.fireEvent("blockBreak", ctx, false);
    }

    @EventHandler
    public void onBlockPlace(BlockPlaceEvent event) {
        Player player = event.getPlayer();
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventBlock = event.getBlockPlaced();
        ctx.eventItem = normalizeItem(event.getItemInHand());
        ctx.cancellable = event;
        engine.fireEvent("blockPlace", ctx, false);
    }

    @EventHandler
    public void onInteract(PlayerInteractEvent event) {
        // The event fires once per hand; only the main hand counts,
        // or every click would run its handlers twice.
        if (event.getHand() != EquipmentSlot.HAND) return;
        String kind = switch (event.getAction()) {
            case LEFT_CLICK_BLOCK, LEFT_CLICK_AIR -> "leftClick";
            case RIGHT_CLICK_BLOCK, RIGHT_CLICK_AIR -> "rightClick";
            default -> null; // PHYSICAL (pressure plates and the like) is not a click
        };
        if (kind == null) return;
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.eventBlock = event.getClickedBlock();
        ctx.eventItem = normalizeItem(event.getItem());
        ctx.cancellable = event;
        engine.fireEvent(kind, ctx, false);
    }

    @EventHandler
    public void onInteractEntity(PlayerInteractEntityEvent event) {
        // Right-clicking an entity has no clicked block; the
        // target travels as the clicked-entity value instead. The
        // event fires once per hand like the block interact
        // event, and only the main hand counts. (The "at entity"
        // variant for armor stands is a subclass and lands here
        // too.)
        if (event.getHand() != EquipmentSlot.HAND) return;
        Player player = event.getPlayer();
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventItem = normalizeItem(player.getInventory().getItemInMainHand());
        ctx.clickedEntity = event.getRightClicked();
        ctx.cancellable = event;
        engine.fireEvent("rightClick", ctx, false);
    }

    // ------------------------------------------------------------------
    // More events (phase 16): pickup, drop, respawn, bed enter /
    // leave — the player forms, matching Skript's bare headers.
    // ------------------------------------------------------------------

    @EventHandler
    public void onPickup(EntityPickupItemEvent event) {
        // Generalized in phase 22: the explicit entity form
        // fires for EVERY picker — mobs and players alike
        // (verified live against the original: a player picking
        // up wheat fired both forms; a zombie fired only the
        // entity form). The bare form stays player-only. The
        // picker travels as the event-entity value; the player
        // values are set when the picker is a player (the
        // original reads player as no value for a mob picker).
        org.bukkit.entity.LivingEntity entity = event.getEntity();
        Engine.Ctx ctx = entity instanceof Player player ? baseCtx(player) : new Engine.Ctx();
        ctx.eventEntity = entity;
        ctx.eventItem = event.getItem().getItemStack();
        ctx.cancellable = event;
        if (entity instanceof Player) engine.fireEvent("pickup", ctx, false);
        engine.fireEvent("entityPickup", ctx, false);
    }

    @EventHandler
    public void onDrop(PlayerDropItemEvent event) {
        Player player = event.getPlayer();
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventItem = event.getItemDrop().getItemStack();
        ctx.cancellable = event;
        engine.fireEvent("drop", ctx, false);
    }

    @EventHandler
    public void onEntityDrop(EntityDropItemEvent event) {
        // The entity drop form (phase 22): a NON-player entity
        // drops an item — a chicken laying an egg is the
        // canonical case. Player drops never reach this event
        // (they are PlayerDropItemEvent, the bare form above),
        // matching the original, where the entity form stays
        // silent for a player's toss (verified live). The
        // dropper is the event-entity; the dropped Item entity
        // itself travels as the dropped-item value, and its
        // stack as the event-item.
        Engine.Ctx ctx = new Engine.Ctx();
        ctx.eventEntity = event.getEntity();
        ctx.droppedItem = event.getItemDrop();
        ctx.eventItem = event.getItemDrop().getItemStack();
        ctx.cancellable = event;
        engine.fireEvent("entityDrop", ctx, false);
    }

    // ------------------------------------------------------------------
    // Fishing (phase 22): PlayerFishEvent states dispatch to the
    // state sub-events, and every state also fires the generic
    // state-change event with the state name the original prints
    // (all mapping pairs verified live against the real Skript).
    // The caught value exists only for the two catch states:
    // an Item entity for a fish (the event-entity and the
    // dropped-item values both), the hooked entity for an
    // entity catch. Fishing events have no event-item.
    // ------------------------------------------------------------------

    @EventHandler
    public void onFish(PlayerFishEvent event) {
        String kind = switch (event.getState()) {
            case FISHING -> "fishCast";
            case LURED -> "fishApproach";
            case BITE -> "fishBite";
            case CAUGHT_FISH -> "fishCaught";
            case CAUGHT_ENTITY -> "entityHooked";
            case IN_GROUND -> "hookInGround";
            case FAILED_ATTEMPT -> "fishEscape";
            case REEL_IN -> "fishReelIn";
        };
        String stateName = switch (event.getState()) {
            case FISHING -> "fishing line cast";
            case LURED -> "lured";
            case BITE -> "bite";
            case CAUGHT_FISH -> "fish caught";
            case CAUGHT_ENTITY -> "entity caught";
            case IN_GROUND -> "bobber in ground";
            case FAILED_ATTEMPT -> "fish escape";
            case REEL_IN -> "reel in";
        };
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.fishingState = stateName;
        ctx.fishingHook = event.getHook();
        ctx.cancellable = event;
        if (event.getCaught() != null) {
            ctx.eventEntity = event.getCaught();
            if (event.getCaught() instanceof org.bukkit.entity.Item item) {
                ctx.droppedItem = item;
            }
        }
        engine.fireEvent(kind, ctx, false);
        engine.fireEvent("fishingStateChange", ctx, false);
    }

    @EventHandler
    public void onRespawn(PlayerRespawnEvent event) {
        // No cancellable is packed: Skript rejects "cancel event"
        // inside an on-respawn handler at parse time ("An on
        // respawn event cannot be cancelled"), and Bukkit's
        // respawn event is not cancellable either — a cancel in
        // an engine handler is the established no-op.
        engine.fireEvent("respawn", baseCtx(event.getPlayer()), false);
    }

    @EventHandler
    public void onBedEnter(PlayerBedEnterEvent event) {
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.eventBlock = event.getBed();
        ctx.cancellable = event;
        engine.fireEvent("bedEnter", ctx, false);
    }

    @EventHandler
    public void onBedLeave(PlayerBedLeaveEvent event) {
        // PlayerBedLeaveEvent is not cancellable in Bukkit.
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.eventBlock = event.getBed();
        engine.fireEvent("bedLeave", ctx, false);
    }

    @EventHandler
    public void onDamage(EntityDamageEvent event) {
        // The bare player / event-player stay unset on purpose:
        // Skript has no player value in a damage event ("There's
        // no player in an on damage event" is a parse error there),
        // so scripts address the participants through the victim
        // and attacker expressions instead.
        Engine.Ctx ctx = new Engine.Ctx();
        ctx.victim = event.getEntity();
        if (event instanceof EntityDamageByEntityEvent byEntity) {
            ctx.attacker = resolveAttacker(byEntity.getDamager());
        }
        ctx.damageEvent = event;
        ctx.cancellable = event;
        engine.fireEvent("damage", ctx, false);
    }

    // ------------------------------------------------------------------
    // Inventory events (phase 17): clicks and closes. The click
    // listener fires for every inventory click, in script GUIs
    // and vanilla containers alike, mirroring Skript's event; the
    // context carries the view's top inventory, the clicked
    // slot's item (no value for an empty slot), and both slot
    // indices (within the clicked inventory, and raw within the
    // whole view). Cancellation writes through to the Bukkit
    // event, so a cancelled click moves nothing. Click and close
    // contexts also carry the top inventory's registered GUI id
    // (feedback B3), read from the engine's registry — never
    // from the inventory's title, which anyone can copy.
    // ------------------------------------------------------------------

    @EventHandler
    public void onInventoryClick(InventoryClickEvent event) {
        if (!(event.getWhoClicked() instanceof Player player)) return;
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventInventory = event.getInventory();
        ctx.guiEventId = engine.guiIdOf(event.getInventory());
        ctx.eventItem = normalizeItem(event.getCurrentItem());
        ctx.cursorItem = normalizeItem(event.getCursor());
        ctx.clickType = clickTypeName(event.getClick());
        ctx.clickedSlot = (double) event.getSlot();
        ctx.clickedRawSlot = (double) event.getRawSlot();
        ctx.cancellable = event;
        engine.fireEvent("inventoryClick", ctx, false);
    }

    @EventHandler
    public void onInventoryClose(InventoryCloseEvent event) {
        if (!(event.getPlayer() instanceof Player player)) return;
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventInventory = event.getInventory();
        ctx.guiEventId = engine.guiIdOf(event.getInventory());
        engine.fireEvent("inventoryClose", ctx, false);
    }

    /** The original's print form of a Bukkit click type (probed against the real Skript 2.17.1). */
    private static String clickTypeName(ClickType clickType) {
        return switch (clickType) {
            case LEFT -> "left mouse button";
            case RIGHT -> "right mouse button";
            case SHIFT_LEFT -> "left mouse button with shift";
            case SHIFT_RIGHT -> "right mouse button with shift";
            case MIDDLE -> "middle mouse button";
            case DROP -> "drop key";
            case NUMBER_KEY -> "number key";
            // Unprobed forms (DOUBLE_CLICK, CONTROL_DROP, CREATIVE,
            // SWAP_OFFHAND, WINDOW_BORDER_*, UNKNOWN): the enum name
            // in words, as a best-effort fallback.
            default -> clickType.name().toLowerCase(java.util.Locale.ROOT).replace('_', ' ');
        };
    }

    // ------------------------------------------------------------------
    // Inventory drags (phase 28): the event-item is the POST-drag
    // cursor and stays an item value even when empty (an air stack
    // of amount 0 — the original prints "0 airs"), unlike clicks,
    // where an empty event-item is no value. The affected slots are
    // the new-items map's keys, so slots the drag skips (an
    // incompatible item already sitting there) never appear.
    // Cancelling the drag stops the distribution; cancelling
    // clicks does NOT stop drags (probed live), so a GUI guard
    // has to cancel both events.
    // ------------------------------------------------------------------

    @EventHandler
    public void onInventoryDrag(InventoryDragEvent event) {
        if (!(event.getWhoClicked() instanceof Player player)) return;
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventInventory = event.getInventory();
        ItemStack cursor = event.getCursor();
        ctx.eventItem = cursor == null ? new ItemStack(Material.AIR, 0) : cursor.clone();
        ctx.cursorItem = normalizeItem(event.getOldCursor());
        List<Object> draggedSlots = new ArrayList<>();
        int topSize = event.getView().getTopInventory().getSize();
        for (int rawSlot : event.getNewItems().keySet()) {
            Inventory inv = rawSlot < topSize
                    ? event.getView().getTopInventory()
                    : event.getView().getBottomInventory();
            draggedSlots.add(new Engine.SlotRef(inv, event.getView().convertSlot(rawSlot)));
        }
        ctx.draggedSlots = draggedSlots;
        ctx.cancellable = event;
        engine.fireEvent("inventoryDrag", ctx, false);
    }

    // ------------------------------------------------------------------
    // More events (feedback batch D): consume, craft, projectile
    // hit, toggle sneak — core language, fired from the Bukkit
    // events the task spec names — plus the swap-hand event,
    // which is engine-only (Skript has no header for it under
    // any spelling, so Skript-mode deployment skips scripts
    // that use it; see ENGINE_ONLY_EVENTS on the TS side).
    // ------------------------------------------------------------------

    @EventHandler
    public void onConsume(PlayerItemConsumeEvent event) {
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.eventItem = normalizeItem(event.getItem());
        ctx.cancellable = event;
        engine.fireEvent("consume", ctx, false);
    }

    @EventHandler
    public void onCraft(CraftItemEvent event) {
        if (!(event.getWhoClicked() instanceof Player player)) return;
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventItem = normalizeItem(event.getRecipe().getResult());
        ctx.eventInventory = event.getInventory();
        ctx.cancellable = event;
        engine.fireEvent("craft", ctx, false);
    }

    @EventHandler
    public void onProjectileHit(ProjectileHitEvent event) {
        // Like the damage listener, the bare player values stay
        // unset: the participants travel as attacker (the
        // shooter, when it is an entity) and victim (the hit
        // entity), and the hit block as the event-block. A block
        // hit has no victim; an entity hit has no block. The
        // Bukkit event is NOT cancellable, so no cancellable is
        // packed — a cancel in a handler is the established
        // no-op, as with respawn.
        Engine.Ctx ctx = new Engine.Ctx();
        if (event.getEntity().getShooter() instanceof Entity shooter) {
            ctx.attacker = shooter;
        }
        ctx.victim = event.getHitEntity();
        ctx.eventBlock = event.getHitBlock();
        engine.fireEvent("projectileHit", ctx, false);
    }

    @EventHandler
    public void onToggleSneak(PlayerToggleSneakEvent event) {
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.cancellable = event;
        engine.fireEvent("toggleSneak", ctx, false);
    }

    @EventHandler
    public void onSwapHand(PlayerSwapHandItemsEvent event) {
        // The event-item is the item moving INTO the main hand
        // (the event's main-hand item is the post-swap one).
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.eventItem = normalizeItem(event.getMainHandItem());
        ctx.cancellable = event;
        engine.fireEvent("swapHand", ctx, false);
    }

    // ------------------------------------------------------------------
    // Smelt and move events (ext-events U1/U2, core language —
    // both headers exist in the original and were probed against
    // the real Skript 2.17.1), plus the engine-only area
    // enter/leave events (U3), which ride the same move listener:
    // whenever a player's BLOCK position changes, the engine
    // compares the destination against every defineArea cuboid
    // and fires the transition events. A move cancelled by a
    // move handler never happened, so it produces no area
    // transition either.
    // ------------------------------------------------------------------

    @EventHandler
    public void onSmelt(FurnaceSmeltEvent event) {
        // No player in a smelt event (the original rejects
        // `player` there at parse time). The generic event-item
        // is the furnace block in item form, as in the original;
        // the filter's "of" slot matches the SOURCE stack, and
        // the result rides the live event (smeltedItem /
        // setSmeltedItem).
        Engine.Ctx ctx = new Engine.Ctx();
        ctx.eventBlock = event.getBlock();
        ctx.eventItem = new ItemStack(event.getBlock().getType());
        ctx.smeltSource = normalizeItem(event.getSource() == null ? null : event.getSource().clone());
        ctx.smeltEvent = event;
        ctx.cancellable = event;
        engine.fireEvent("smelt", ctx, false);
    }

    @EventHandler
    public void onPlayerMove(PlayerMoveEvent event) {
        Location from = event.getFrom();
        Location to = event.getTo();
        // Look-only changes are not moves (probed in the
        // original: rotating the head fires nothing).
        if (from.getX() == to.getX() && from.getY() == to.getY() && from.getZ() == to.getZ()) {
            return;
        }
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.eventLocation = to.clone();
        ctx.pastEventLocation = from.clone();
        ctx.cancellable = event;
        engine.fireEvent("move", ctx, false);
        if (event.isCancelled()) return;
        if (from.getBlockX() != to.getBlockX()
                || from.getBlockY() != to.getBlockY()
                || from.getBlockZ() != to.getBlockZ()) {
            updateAreas(event.getPlayer(), from, to);
        }
    }

    /** The area names each online player is currently inside, by player id (ext-events U3). */
    private final java.util.Map<java.util.UUID, java.util.Set<String>> areaMembership = new java.util.HashMap<>();

    /** Record the areas a player is inside without firing any event (the join baseline). */
    private void areaBaseline(Player player) {
        java.util.Set<String> inside = new java.util.HashSet<>();
        for (Engine.AreaDef area : engine.areas()) {
            if (area.contains(player.getLocation())) inside.add(area.name());
        }
        areaMembership.put(player.getUniqueId(), inside);
    }

    private void areaTrackerClear(Player player) {
        areaMembership.remove(player.getUniqueId());
    }

    /** Fire areaEnter / areaLeave for every area whose membership the block move changed. */
    private void updateAreas(Player player, Location from, Location to) {
        java.util.Set<String> before = areaMembership.computeIfAbsent(player.getUniqueId(), id -> {
            // No baseline (e.g. the program was reloaded while the
            // player was online): derive it from the origin side.
            java.util.Set<String> s = new java.util.HashSet<>();
            for (Engine.AreaDef area : engine.areas()) {
                if (area.contains(from)) s.add(area.name());
            }
            return s;
        });
        for (Engine.AreaDef area : engine.areas()) {
            boolean was = before.contains(area.name());
            boolean now = area.contains(to);
            if (was == now) continue;
            Engine.Ctx ctx = baseCtx(player);
            ctx.areaName = area.name();
            ctx.eventLocation = to.clone();
            ctx.pastEventLocation = from.clone();
            if (now) {
                before.add(area.name());
                engine.fireEvent("areaEnter", ctx, false);
            } else {
                before.remove(area.name());
                engine.fireEvent("areaLeave", ctx, false);
            }
        }
    }

    /**
     * Normalize an event's item value. Bukkit is inconsistent about
     * empty hands: the inventory reports an air stack while the
     * interact event reports null. Scripts see one rule — an empty
     * hand means the event has no item value at all, matching the
     * real Skript (verified live: a click with an empty hand reads
     * its event-item as <none>, not "air").
     */
    private static ItemStack normalizeItem(ItemStack item) {
        return item == null || item.getType().isAir() ? null : item;
    }
}
