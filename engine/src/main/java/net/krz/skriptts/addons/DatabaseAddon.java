package net.krz.skriptts.addons;

import net.krz.skriptts.api.Extension;
import net.krz.skriptts.api.Template;
import net.krz.skriptts.api.VariableRef;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * SQL databases over JDBC. The query is a template: its literal text
 * is the author's SQL and every expression in it is bound as a ?
 * parameter, never inlined. The optional store variable receives the
 * result rows (see Database#execute).
 */
final class DatabaseAddon extends Addon {

    private final JavaPlugin plugin;
    private Database database;

    DatabaseAddon(JavaPlugin plugin) {
        this.plugin = plugin;
    }

    @Override
    void register(Extension on) {
        on
                .statement("dbExecute", call -> {
                    if (!(call.value("datasource") instanceof Database.DataSource source)) {
                        plugin.getLogger().warning("skript-ts: dbExecute target is not a data source");
                        return;
                    }
                    Template query = call.template("query");
                    VariableRef store = call.variable("store");
                    database.execute(source, query.join("?"), query.parameters(), store);
                })
                .expression("dataSource", call -> {
                    String url = call.text("url");
                    if (url == null) return null;
                    try {
                        return database.parseDataSource(url);
                    } catch (IllegalArgumentException e) {
                        plugin.getLogger().warning("skript-ts: " + e.getMessage());
                        return null;
                    }
                })
                .expression("dbLastError", call -> database.lastError());
    }

    @Override
    void start() {
        database = new Database(plugin.getDataFolder().toPath(), plugin.getLogger());
    }
}
