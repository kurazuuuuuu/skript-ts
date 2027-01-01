package net.krz.skriptts.testplugin;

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
        if (getServer().getPluginManager().getPlugin("Vault") == null) return;
        getServer().getServicesManager().register(Economy.class, new TestEconomy(), this, ServicePriority.Normal);
    }
}
