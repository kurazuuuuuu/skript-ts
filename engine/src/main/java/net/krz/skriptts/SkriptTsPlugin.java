package net.krz.skriptts;

import net.krz.skriptts.addons.Addons;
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
    private Addons addons;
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
        // loads and migrates, and the addons have sections of their
        // own.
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
        net.krz.skriptts.api.Extension builtins = extensions.registerBuiltins(this, "builtin");
        engine.registerBuiltins(builtins);
        WorldBorders.register(builtins);
        // ChoicesFeature fires the event.
        builtins.event("choice").expression("choiceKey", call -> call.eventValue("choiceKey"));
        addons = new Addons(this, configMap != null ? configMap : Map.of());
        addons.register((namespace, version) -> extensions.registerAddon(this, namespace, version));
        // The wait statement's continuations run on the main thread
        // through the Bukkit scheduler (phase 12).
        engine.setDelayHost((ticks, task) ->
                getServer().getScheduler().runTaskLater(this, task, ticks));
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
        if (addons != null) addons.stop(this::stop);
        if (variables != null) stop("Variables.save", variables::save);
        if (variablesWriter != null) stop("variablesWriter.shutdown", variablesWriter::shutdown);
    }

    private void stop(String name, Runnable step) {
        Engine.attempt(getLogger(), name, step);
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
        addons.programEnds();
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
                    try {
                        String refusal = pluginApis.declare(root, checkpoint);
                        if (refusal == null) refusal = extensions.checkScript(root);
                        if (refusal != null) throw new IllegalArgumentException(refusal);
                        if (root.get("extensions") instanceof Map<?, ?> used) addons.start(used.keySet());
                    } catch (RuntimeException | LinkageError e) {
                        // The refused script's plugin APIs go too, so
                        // they cannot refuse a later script for
                        // contradicting one that never loaded.
                        pluginApis.rollback(checkpoint);
                        throw e;
                    }
                    Object order = root.get("loadOrder");
                    double loadOrder = order instanceof Number num ? num.doubleValue() : 0;
                    parsedScripts.add(new ParsedScript(name, loadOrder, bodyList));
                    scripts++;
                } catch (Exception e) {
                    getLogger().severe("Failed to load " + name + ": " + e.getMessage());
                    failedFiles.add(name);
                } catch (LinkageError e) {
                    // An addon whose classes are gone: the jar was
                    // replaced while the server runs. The message of
                    // such an error is only the name of the class.
                    getLogger().severe("Failed to load " + name + ": " + e);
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
