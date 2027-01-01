package net.krz.skriptts.testplugin;

import net.milkbowl.vault.economy.Economy;
import org.bukkit.plugin.ServicePriority;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * The plugin that the sample examples/vault.ts is tried against: an
 * economy for Vault. `verify` puts it into the sandbox, and only when it
 * tests this repository (src/cli/engine.ts).
 */
public final class TestPlugin extends JavaPlugin {
    @Override
    public void onEnable() {
        if (getServer().getPluginManager().getPlugin("Vault") == null) return;
        getServer().getServicesManager().register(Economy.class, new TestEconomy(), this, ServicePriority.Normal);
    }
}
