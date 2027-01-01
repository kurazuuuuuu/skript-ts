package net.krz.skriptts;

import io.papermc.paper.plugin.configuration.PluginMeta;
import io.papermc.paper.plugin.lifecycle.event.LifecycleEventManager;
import java.io.File;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.logging.Handler;
import java.util.logging.LogRecord;
import java.util.logging.Logger;
import org.bukkit.Server;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.configuration.file.FileConfiguration;
import org.bukkit.generator.BiomeProvider;
import org.bukkit.generator.ChunkGenerator;
import net.krz.skriptts.pluginapis.Shop;
import org.bukkit.plugin.Plugin;
import org.bukkit.plugin.PluginDescriptionFile;
import org.bukkit.plugin.PluginLoader;

/**
 * Unit checks for the extension registry's load-time check
 * (docs/extensions.md), run by engine/test.sh: which scripts are
 * refused, and the version rule (same major, registered
 * minor.patch at least the required one).
 */
public final class ExtensionsTest {
    private static int failures = 0;

    private static void check(boolean condition, String label) {
        if (condition) {
            System.out.println("ok - " + label);
        } else {
            failures++;
            System.out.println("FAIL - " + label);
        }
    }

    /**
     * A plugin with a name and nothing else. A class, not a
     * java.lang.reflect.Proxy: a proxy resolves every type in the
     * interface's signatures, and engine/libs lacks the logging
     * libraries that Plugin's default methods return.
     */
    record NamedPlugin(String getName) implements Plugin {
        @Override public File getDataFolder() { return null; }
        @Override public PluginDescriptionFile getDescription() { return null; }
        @Override public PluginMeta getPluginMeta() { return null; }
        @Override public FileConfiguration getConfig() { return null; }
        @Override public InputStream getResource(String filename) { return null; }
        @Override public void saveConfig() { }
        @Override public void saveDefaultConfig() { }
        @Override public void saveResource(String path, boolean replace) { }
        @Override public void reloadConfig() { }
        @Override public PluginLoader getPluginLoader() { return null; }
        @Override public Server getServer() { return null; }
        @Override public boolean isEnabled() { return true; }
        @Override public void onDisable() { }
        @Override public void onLoad() { }
        @Override public void onEnable() { }
        @Override public boolean isNaggable() { return false; }
        @Override public void setNaggable(boolean canNag) { }
        @Override public ChunkGenerator getDefaultWorldGenerator(String world, String id) { return null; }
        @Override public BiomeProvider getDefaultBiomeProvider(String world, String id) { return null; }
        @Override public Logger getLogger() { return null; }
        @Override public LifecycleEventManager<Plugin> getLifecycleManager() { return null; }
        @Override public String namespace() { return getName; }

        @Override
        public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
            return false;
        }

        @Override
        public List<String> onTabComplete(CommandSender sender, Command command, String label, String[] args) {
            return null;
        }
    }

    private static Map<String, Object> script(Map<String, Object> extensions, Object... body) {
        return extensions == null
                ? Map.of("kind", "script", "body", List.of(body))
                : Map.of("kind", "script", "body", List.of(body), "extensions", extensions);
    }

    private static Map<String, Object> stmt(String id) {
        return Map.of("kind", "extStmt", "id", id, "args", Map.of());
    }

    public static void main(String[] args) {
        check(Extensions.compatible("1.2.0", "1.2.0"), "same version is compatible");
        check(Extensions.compatible("1.3.0", "1.2.5"), "newer minor serves an older minor");
        check(Extensions.compatible("1.2.5", "1.2.1"), "newer patch serves an older patch");
        check(!Extensions.compatible("1.2.0", "1.3.0"), "older minor does not serve a newer minor");
        check(!Extensions.compatible("2.0.0", "1.0.0"), "a different major is incompatible");
        check(!Extensions.compatible("1.0.0", "x"), "a malformed required version is incompatible");

        Extensions ext = new Extensions(Logger.getLogger("test"));
        Map<String, Object> onJoin = Map.of("kind", "event", "event", "join",
                "body", List.of(stmt("coins:give")));
        check(ext.checkScript(script(null)) == null, "a script without extensions loads");
        String missing = ext.checkScript(script(Map.of("coins", "1.0.0"), onJoin));
        check(missing != null && missing.contains("not registered"), "an unregistered namespace is refused: " + missing);

        Plugin owner = new NamedPlugin("CoinsPlugin");
        ext.register(owner, "coins", "1.1.0").statement("give", call -> { }).event("paid");
        check(ext.checkScript(script(Map.of("coins", "1.0.0"), onJoin)) == null, "a served script loads");
        String tooNew = ext.checkScript(script(Map.of("coins", "1.2.0"), onJoin));
        check(tooNew != null && tooNew.contains("not served"), "a newer required version is refused: " + tooNew);
        String unknown = ext.checkScript(script(Map.of("coins", "1.0.0"),
                Map.of("kind", "event", "event", "join", "body", List.of(stmt("coins:take")))));
        check(unknown != null && unknown.contains("'coins:take' is not handled"), "an undeclared construct is refused: " + unknown);
        String wrongCategory = ext.checkScript(script(Map.of("coins", "1.0.0"),
                Map.of("kind", "extEvent", "id", "coins:give", "args", Map.of(), "body", List.of())));
        check(wrongCategory != null && wrongCategory.contains("event 'coins:give'"), "a construct in the wrong category is refused");
        String unrecorded = ext.checkScript(script(Map.of("coins", "1.0.0"),
                Map.of("kind", "event", "event", "join", "body", List.of(stmt("other:x")))));
        check(unrecorded != null && unrecorded.contains("missing from the script's extensions record"),
                "a namespace missing from the record is refused");

        boolean threw = false;
        try {
            ext.register(owner, "coins", "1.0.0").statement("give", call -> { }).statement("give", call -> { });
        } catch (IllegalArgumentException e) {
            threw = true;
        }
        check(threw, "declaring a construct twice throws");

        List<String> logged = new ArrayList<>();
        Logger logger = Logger.getLogger("ExtensionsTest.listeners");
        logger.setUseParentHandlers(false);
        logger.addHandler(new Handler() {
            @Override public void publish(LogRecord record) { logged.add(record.getMessage()); }
            @Override public void flush() { }
            @Override public void close() { }
        });
        Extensions listening = new Extensions(logger);
        boolean[] heard = {false};
        listening.register(owner, "coins", "1.0.0")
                .onScriptsLoaded(() -> { throw new NoClassDefFoundError("x"); })
                .onScriptsLoaded(() -> heard[0] = true);
        logged.clear();
        listening.scriptsLoaded();
        check(heard[0], "a listener runs after one that failed");
        check(logged.equals(List.of("skript-ts: coins.onScriptsLoaded failed")), "a failed listener is logged: " + logged);

        Plugin engine = new NamedPlugin("skript-ts");
        ext.registerBuiltins(engine, "builtin").statement("timerCreate", call -> { });
        check(ext.checkScript(script(null, Map.of("kind", "event", "event", "join",
                "body", List.of(stmt("skript-ts:timerCreate"))))) == null,
                "a builtin needs no extensions record entry");
        String noBuiltin = ext.checkScript(script(null, Map.of("kind", "event", "event", "join",
                "body", List.of(stmt("skript-ts:nope")))));
        String buildAgain = "the script was built with another version of skript-ts than this"
                + " skript-ts.jar; build it again, and use the jar of that same version: ";
        check((buildAgain + "builtin statement 'skript-ts:nope' is not provided by this engine").equals(noBuiltin),
                "an unknown builtin is refused: " + noBuiltin);

        ext.registerAddon(engine, "skript-ts-timers", "1.1.0").statement("timerCreate", call -> { });
        Map<String, Object> timer = Map.of("kind", "event", "event", "join",
                "body", List.of(stmt("skript-ts-timers:timerCreate")));
        check(ext.checkScript(script(Map.of("skript-ts-timers", "1.0.0"), timer)) == null, "an addon serves a script");
        String newerAddon = ext.checkScript(script(Map.of("skript-ts-timers", "1.2.0"), timer));
        check((buildAgain + "the jar has the addon 'skript-ts-timers' 1.1.0, not 1.2.0").equals(newerAddon),
                "a script for a newer addon is refused: " + newerAddon);
        String noAddon = ext.checkScript(script(Map.of("skript-ts-mail", "1.0.0")));
        check((buildAgain + "the jar has no addon 'skript-ts-mail' (names that begin with 'skript-ts-' are reserved for"
                + " the addons of skript-ts; an extension of a plugin needs another name)").equals(noAddon),
                "a script for an addon the jar lacks is refused: " + noAddon);
        String noConstruct = ext.checkScript(script(Map.of("skript-ts-timers", "1.0.0"),
                Map.of("kind", "event", "event", "join", "body", List.of(stmt("skript-ts-timers:nope")))));
        check((buildAgain + "extension statement 'skript-ts-timers:nope' is not handled by skript-ts 1.1.0")
                .equals(noConstruct), "a construct the addon lacks is refused: " + noConstruct);

        for (String namespace : List.of("skript-ts", "skript-ts-timers", "skript-ts-other")) {
            boolean reserved = false;
            try {
                ext.register(owner, namespace, "1.0.0");
            } catch (IllegalArgumentException e) {
                reserved = true;
            }
            check(reserved, "a plugin cannot register " + namespace);
            check(ext.registerPluginApi(owner, namespace) == null, "nor can a plugin API: " + namespace);
        }

        ext.unregisterAll(owner);
        String gone = ext.checkScript(script(Map.of("coins", "1.0.0"), onJoin));
        check(gone != null && gone.contains("not registered"), "a disabled plugin's namespace is refused");

        // text() of a non-text argument is the value as a text:
        // a missing value is "", never "<none>", and a value's
        // own codes stay (issue #235; before the fix both went
        // through the extension rendering and came out "<none>"
        // and "" respectively).
        try {
            java.nio.file.Path file = java.nio.file.Files.createTempFile("skript-ts-ext-test", ".json");
            Variables vars = new Variables(file, Logger.getLogger("ExtensionsTest.vars"), task -> { });
            vars.set("setvar", "§c");
            Engine textEngine = new Engine(vars, Logger.getLogger("ExtensionsTest.engine"));
            Extensions ext2 = new Extensions(Logger.getLogger("ExtensionsTest.ext2"));
            List<String> captured = new ArrayList<>();
            ext2.register(new NamedPlugin("TextPlugin"), "test", "1.0.0")
                    .statement("capture", call -> captured.add(call.text("arg")));
            textEngine.setExtensions(ext2);
            java.util.function.Consumer<Map<String, Object>> run = arg -> {
                captured.clear();
                Map<String, Object> stmtNode = Map.of("kind", "extStmt", "id", "test:capture",
                        "args", Map.of("arg", arg));
                textEngine.setProgram(List.of(Map.of("kind", "event", "event", "join", "body", List.of(stmtNode))));
                textEngine.fireEvent("join", new Engine.Ctx(), false);
            };
            run.accept(Map.of("kind", "variable", "name", "unsetvar"));
            check(captured.equals(List.of("")), "text() of an unset variable is empty: " + captured);
            run.accept(Map.of("kind", "variable", "name", "setvar"));
            check(captured.equals(List.of("§c")), "text() keeps a value's own trailing code: " + captured);
            run.accept(Map.of("kind", "string", "value", "&cx"));
            check(captured.equals(List.of("§cx")), "text() of a literal is color-parsed: " + captured);

            // A plugin API's text argument is the same text an
            // extension's text() gets for the same argument node:
            // both go through ExtCall.value(), which drops a
            // literal's or format's trailing codes and keeps a
            // value's own. Run both handlers over the same nodes
            // and compare what each was given.
            vars.set("setvar2", "x§a§b");
            PluginApis.Host host = new PluginApis.Host() {
                @Override public Plugin plugin(String name) {
                    return "Shop".equals(name) ? new NamedPlugin("Shop") : null;
                }
                @Override public Object service(Class<?> type) {
                    return type == Shop.class ? new Shop() : null;
                }
            };
            PluginApis apis = new PluginApis(new NamedPlugin("skript-ts"), ext2, host,
                    Logger.getLogger("ExtensionsTest.apis"));
            Map<String, Object> echoStmt = Map.of("args", Map.of("arg", "text"),
                    "call", List.of(Map.of("name", "echo", "args", List.of(Map.of("arg", "arg")))));
            String refusal = apis.declare(Map.of("kind", "script", "body", List.of(), "pluginApis",
                    Map.of("shop", Map.of("plugin", "Shop", "service", Shop.class.getName(),
                            "statements", Map.of("echoStmt", echoStmt)))));
            check(refusal == null, "a plugin API over Shop declares: " + refusal);
            java.util.function.Consumer<Map<String, Object>> runPlugin = arg -> {
                Shop.lastEcho = null;
                Map<String, Object> stmtNode = Map.of("kind", "extStmt", "id", "shop:echoStmt",
                        "args", Map.of("arg", arg));
                textEngine.setProgram(List.of(Map.of("kind", "event", "event", "join", "body", List.of(stmtNode))));
                textEngine.fireEvent("join", new Engine.Ctx(), false);
            };
            List<Map<String, Object>> sameArgs = List.of(
                    Map.of("kind", "variable", "name", "setvar"),
                    Map.of("kind", "variable", "name", "setvar2"),
                    Map.of("kind", "string", "value", "&cx§a"),
                    Map.of("kind", "format", "parts", List.of(
                            Map.of("kind", "string", "value", "&c"),
                            Map.of("kind", "variable", "name", "setvar"))),
                    Map.of("kind", "string", "value", "&c"));
            List<String> expected = List.of("§c", "x§a§b", "§cx", "", "");
            for (int i = 0; i < sameArgs.size(); i++) {
                run.accept(sameArgs.get(i));
                String extensionText = captured.get(0);
                runPlugin.accept(sameArgs.get(i));
                check(java.util.Objects.equals(Shop.lastEcho, extensionText)
                                && java.util.Objects.equals(extensionText, expected.get(i)),
                        "extension and plugin text() agree on " + sameArgs.get(i)
                                + ": extension=" + extensionText + " plugin=" + Shop.lastEcho);
            }
        } catch (Exception e) {
            check(false, "extension text() checks threw: " + e);
        }

        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all extension checks passed");
    }
}
