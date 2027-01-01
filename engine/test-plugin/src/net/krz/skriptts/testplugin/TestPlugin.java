package net.krz.skriptts.testplugin;

import net.krz.skriptts.api.SkriptTsApi;
import net.milkbowl.vault.economy.Economy;
import org.bukkit.inventory.ItemStack;
import org.bukkit.plugin.ServicePriority;
import org.bukkit.plugin.java.JavaPlugin;

import java.util.Locale;

/**
 * The plugin that the sample examples/vault.ts is tried against: an
 * economy for Vault. `verify` puts it into the sandbox, and only when it
 * tests this repository (src/cli/engine.ts).
 */
public final class TestPlugin extends JavaPlugin {
    /** The vault sample's item-argument probe: what stack arrived, as `<material>x<amount>`. */
    public static String describeItem(ItemStack item) {
        return item == null ? "null"
                : item.getType().name().toLowerCase(Locale.ROOT) + "x" + item.getAmount();
    }

    @Override
    public void onEnable() {
        // The extension probe: what stack Call.item() hands a handler
        // when the script passes a bare item name (the vault sample).
        SkriptTsApi api = getServer().getServicesManager().load(SkriptTsApi.class);
        if (api != null) {
            api.register(this, "testextitems", "1.0.0")
                    .expression("describeItem", call -> describeItem(call.item("item")));
        }
        if (getServer().getPluginManager().getPlugin("Vault") == null) return;
        getServer().getServicesManager().register(Economy.class, new TestEconomy(), this, ServicePriority.Normal);
    }
}
