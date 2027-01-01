package net.krz.skriptts.addons;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.BiConsumer;
import net.krz.skriptts.Json;
import net.krz.skriptts.api.Call;
import net.krz.skriptts.api.Extension;
import net.krz.skriptts.api.Template;
import net.krz.skriptts.api.VariableRef;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * Cloudflare D1 and R2. Every operation carries the UUID of the
 * player whose context started it, so completeCf can restore
 * player() in the cfResponse event.
 */
final class CloudflareAddon extends Addon {

    private final JavaPlugin plugin;
    private final Map<?, ?> config;
    private Extension on;
    private Cloudflare cloudflare;

    /** @param config the cloudflare section of config.json */
    CloudflareAddon(JavaPlugin plugin, Map<?, ?> config) {
        this.plugin = plugin;
        this.config = config;
    }

    @Override
    void register(Extension on) {
        this.on = on;
        on
                .statement("cfD1Query", call -> {
                    Template sql = call.template("sql");
                    VariableRef store = call.variable("store");
                    cloudflare.d1Query(literal(call, "id"), literal(call, "handle"), sql.join("?"),
                            new ArrayList<>(sql.values()), store,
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
                    VariableRef store = call.variable("store");
                    cloudflare.r2List(literal(call, "id"), literal(call, "handle"), call.text("bucket"),
                            call.has("prefix") ? call.text("prefix") : null,
                            store, timeoutOf(call), originOf(call));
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

    @Override
    void start() {
        // R2 monthly quota breakwater (CF-3): the persistent
        // counter's class limits, defaulting to 10% of the R2 free
        // tier (1M Class A / 10M Class B operations a month).
        long r2ClassALimit = 100_000L;
        long r2ClassBLimit = 1_000_000L;
        if (config.get("r2MonthlyClassALimit") instanceof Number limitA) {
            r2ClassALimit = Math.max(0L, limitA.longValue());
        }
        if (config.get("r2MonthlyClassBLimit") instanceof Number limitB) {
            r2ClassBLimit = Math.max(0L, limitB.longValue());
        }
        // The destination is fixed to api.cloudflare.com;
        // SKRIPTTS_CF_API_BASE_URL overrides it so verification can
        // run against a local stub — never set it on a production
        // server.
        String cfBaseUrl = System.getenv("SKRIPTTS_CF_API_BASE_URL");
        if (cfBaseUrl != null && !cfBaseUrl.isBlank()) {
            plugin.getLogger().warning("skript-ts: WARNING SKRIPTTS_CF_API_BASE_URL is set — Cloudflare API traffic goes to that base URL instead of api.cloudflare.com. This override exists for verification stubs only; do not set it on a production server.");
        }
        // R2 endpoint overrides (CF-3) are per-handle environment
        // variables; warn loudly for every one that is set, like
        // the CF-1 base-URL override above.
        for (String name : System.getenv().keySet()) {
            if (name.startsWith("SKRIPTTS_CF_") && name.endsWith("_R2_ENDPOINT")) {
                plugin.getLogger().warning("skript-ts: WARNING " + name + " is set — R2 traffic for that handle goes to that endpoint (path-style) instead of <account>.r2.cloudflarestorage.com. This override exists for verification stubs only; do not set it on a production server.");
            }
        }
        cloudflare = new Cloudflare(
                result -> plugin.getServer().getScheduler().runTask(plugin, () -> completeCf(result)),
                plugin.getDataFolder().toPath(), r2ClassALimit, r2ClassBLimit, plugin.getLogger());
    }

    @Override
    void stop(BiConsumer<String, Runnable> steps) {
        steps.accept("Cloudflare.shutdown", cloudflare::shutdown);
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
        on.fire("cfResponse", originator, values, args -> true);
    }

    /**
     * The R2 List store mapping (CF-3), following the database
     * list convention: the keys become {@code <var>::1..<n>} text
     * entries in order after clearing the variable's previous
     * entries, and the variable itself holds the key count.
     */
    private void applyCfListStore(Cloudflare.Result result) {
        List<String> keys = result.listKeys();
        LinkedHashMap<String, Object> cells = new LinkedHashMap<>();
        for (int i = 0; i < keys.size(); i++) {
            cells.put(String.valueOf(i + 1), keys.get(i));
        }
        result.storeVar().setWithEntries((double) keys.size(), cells);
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
        List<Map<String, Object>> rows = result.rows();
        if (rows != null && !rows.isEmpty()) {
            LinkedHashMap<String, Object> cells = new LinkedHashMap<>();
            int rowNumber = 1;
            for (Map<String, Object> row : rows) {
                for (Map.Entry<String, Object> cell : row.entrySet()) {
                    Object value = cfCellValue(cell.getValue());
                    if (value != null) {
                        cells.put(cell.getKey().toLowerCase(Locale.ROOT) + "::" + rowNumber, value);
                    }
                }
                rowNumber++;
            }
            result.storeVar().setWithEntries((double) rows.size(), cells);
        } else if (result.changes() > 0) {
            result.storeVar().set(result.changes());
        } else {
            result.storeVar().setWithEntries(0.0, Map.of());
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

    /** A literal argument as text. */
    private static String literal(Call call, String arg) {
        Object value = call.value(arg);
        return value == null ? null : String.valueOf(value);
    }

    /** The UUID of the player in whose context a statement runs, or null outside player contexts. */
    private static UUID originOf(Call call) {
        Player origin = call.eventPlayer();
        return origin != null ? origin.getUniqueId() : null;
    }
}
