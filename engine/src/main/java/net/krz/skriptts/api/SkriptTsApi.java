package net.krz.skriptts.api;

import org.bukkit.plugin.Plugin;

/**
 * Entry point for extension plugins, published through Bukkit's
 * ServicesManager by the skript-ts engine plugin:
 *
 * <pre>{@code
 * SkriptTsApi api = getServer().getServicesManager().load(SkriptTsApi.class);
 * Extension coins = api.register(this, "coins", "1.0.0")
 *         .statement("give", call -> give(call.player("target"), call.number("amount")))
 *         .expression("balance", call -> balance(call.player("target")))
 *         .event("paid");
 * }</pre>
 *
 * Register from {@code onEnable} with {@code depend: [skript-ts]} in
 * plugin.yml: the engine loads scripts on the first server tick,
 * after every plugin is enabled. A namespace registered later takes
 * effect on the next {@code /skript-ts reload}.
 */
public interface SkriptTsApi {

    /**
     * Register the handlers of one extension namespace (the
     * {@code namespace} given to {@code defineExtension} on the
     * TypeScript side). Registering a namespace again replaces the
     * earlier registration. A script is refused at load time when it
     * uses a namespace with no registration, a construct the
     * registration does not declare, or a version this registration
     * cannot serve (different major version, or an older minor/patch).
     *
     * @param version MAJOR.MINOR.PATCH of the handlers
     */
    Extension register(Plugin owner, String namespace, String version);
}
