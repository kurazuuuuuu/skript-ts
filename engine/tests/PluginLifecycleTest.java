package net.krz.skriptts;

import io.papermc.paper.plugin.configuration.PluginMeta;
import io.papermc.paper.plugin.provider.classloader.ConfiguredPluginClassLoader;
import io.papermc.paper.plugin.provider.classloader.PluginClassLoaderGroup;
import java.io.File;
import java.io.IOException;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.lang.reflect.Proxy;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.Deque;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;
import java.util.logging.Handler;
import java.util.logging.LogRecord;
import java.util.logging.Logger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import net.krz.skriptts.api.RuntimeValue;
import net.krz.skriptts.api.SkriptTsApi;
import net.krz.skriptts.api.Template;
import org.bukkit.Bukkit;
import org.bukkit.OfflinePlayer;
import org.bukkit.Server;
import org.bukkit.UnsafeValues;
import org.bukkit.command.CommandMap;
import org.bukkit.plugin.PluginManager;
import org.bukkit.plugin.ServicesManager;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.scheduler.BukkitScheduler;
import org.bukkit.scheduler.BukkitTask;
import org.bukkit.scoreboard.ScoreboardManager;

/**
 * Starts the whole plugin without a server, run by engine/test.sh, and
 * pins the order of what it does: when it is enabled, when it loads
 * scripts that use every addon (databases, HTTP, timers, ...), when it
 * loads them again, and when it is disabled.
 */
public final class PluginLifecycleTest {
    private static int failures = 0;

    private static void check(String label, Object actual, Object expected) {
        if (expected.equals(actual)) {
            System.out.println("ok - " + label);
        } else {
            failures++;
            System.out.println("FAIL - " + label + "\n  expected " + expected + "\n  actual   " + actual);
        }
    }

    // --- a server that notes what is asked of it -------------------------

    /** What the plugin has done, in order. */
    private static final List<String> done = new ArrayList<>();
    /** What the extension of another plugin was given. */
    private static final List<Object> probed = new ArrayList<>();
    private static SkriptTsApi api;
    /** What waits for the next tick; other threads add to it, too. */
    private static final Deque<Runnable> nextTick = new ArrayDeque<>();

    private record Repeating(String name, Runnable run) {
    }

    private static final List<Repeating> repeating = new ArrayList<>();

    private interface Answer {
        Object to(String method, Object[] args);
    }

    private static <T> T fake(Class<T> type, Answer answer) {
        return type.cast(Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type},
                (self, method, args) -> switch (method.getName()) {
                    case "hashCode" -> System.identityHashCode(self);
                    case "equals" -> self == args[0];
                    case "toString" -> type.getSimpleName();
                    default -> answer.to(method.getName(), args);
                }));
    }

    private static Object unexpected(String method) {
        throw new UnsupportedOperationException(method);
    }

    private static final Logger logger = Logger.getLogger("PluginLifecycleTest");

    private static BukkitTask repeat(Object[] args) {
        Repeating task = new Repeating("every " + args[3] + " ticks: " + ownerOf((Runnable) args[1]), (Runnable) args[1]);
        repeating.add(task);
        done.add(task.name);
        return fake(BukkitTask.class, (method, ignored) -> {
            if (!method.equals("cancel")) return unexpected(method);
            repeating.remove(task);
            done.add("cancel " + task.name);
            return null;
        });
    }

    /** The class whose method or lambda this is. */
    private static String ownerOf(Runnable run) {
        String name = run.getClass().getSimpleName();
        return name.contains("$$") ? name.substring(0, name.indexOf("$$")) : name;
    }

    private static Server server() {
        BukkitScheduler scheduler = fake(BukkitScheduler.class, (method, args) -> switch (method) {
            case "runTaskTimer" -> repeat(args);
            case "runTask", "runTaskLater" -> {
                synchronized (nextTick) {
                    nextTick.add((Runnable) args[1]);
                }
                yield null;
            }
            default -> unexpected(method);
        });
        PluginManager plugins = fake(PluginManager.class, (method, args) -> switch (method) {
            case "getPlugin" -> args[0].equals("PlaceholderAPI") ? plugin : null;
            case "registerEvents" -> {
                // The order of the features is that of Features.java.
                if (!(args[0] instanceof Feature)) done.add("listen: " + args[0].getClass().getSimpleName());
                yield null;
            }
            default -> unexpected(method);
        });
        ServicesManager services = fake(ServicesManager.class, (method, args) -> switch (method) {
            case "register" -> {
                api = (SkriptTsApi) args[1];
                yield done.add("serve " + ((Class<?>) args[0]).getSimpleName());
            }
            case "unregisterAll" -> done.add("serve nothing");
            default -> unexpected(method);
        });
        UnsafeValues unsafe = fake(UnsafeValues.class, (method, args) -> null);
        CommandMap commands = fake(CommandMap.class, (method, args) -> unexpected(method));
        ScoreboardManager scoreboards = fake(ScoreboardManager.class, (method, args) -> null);
        return fake(Server.class, (method, args) -> switch (method) {
            case "getScheduler" -> scheduler;
            case "getPluginManager" -> plugins;
            case "getServicesManager" -> services;
            case "getUnsafe" -> unsafe;
            case "getCommandMap" -> commands;
            case "getOfflinePlayers" -> new OfflinePlayer[0];
            case "isPrimaryThread" -> true;
            case "getOnlinePlayers", "getWorlds" -> List.of();
            case "getScoreboardManager" -> scoreboards;
            default -> unexpected(method);
        });
    }

    /** One tick: what was put off until now, then the repeating tasks that the filter takes. */
    private static void tick(String tasksOf) {
        List<Runnable> now;
        synchronized (nextTick) {
            now = new ArrayList<>(nextTick);
            nextTick.clear();
        }
        now.forEach(Runnable::run);
        for (Repeating task : List.copyOf(repeating)) {
            if (tasksOf != null && task.name.endsWith(": " + tasksOf)) task.run.run();
        }
    }

    /** The answers of other threads arrive on a later tick. */
    private static void tickUntil(String variable) {
        for (int i = 0; i < 500 && variable(variable) == null; i++) {
            LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(10));
            tick(null);
        }
    }

    // --- the plugin ------------------------------------------------------

    private static SkriptTsPlugin plugin;

    /** Paper creates a plugin through a class loader of this kind only. */
    private static final class Loader extends URLClassLoader implements ConfiguredPluginClassLoader {
        private final Path dataFolder;
        private final String missing;

        /** @param missing the name of a class that is not there */
        Loader(URL[] classes, Path dataFolder, String missing) {
            super(classes, PluginLifecycleTest.class.getClassLoader());
            this.dataFolder = dataFolder;
            this.missing = missing;
        }

        /** The engine's classes and this test anew, everything else from the parent. */
        @Override
        protected Class<?> loadClass(String name, boolean resolve) throws ClassNotFoundException {
            if (!name.startsWith("net.krz.skriptts.")) return super.loadClass(name, resolve);
            if (name.equals(missing)) throw new ClassNotFoundException(name);
            synchronized (getClassLoadingLock(name)) {
                Class<?> loaded = findLoadedClass(name);
                return loaded != null ? loaded : findClass(name);
            }
        }

        @Override
        public Class<?> loadClass(String name, boolean resolve, boolean global, boolean libraries)
                throws ClassNotFoundException {
            return loadClass(name, resolve);
        }

        @Override
        public void init(JavaPlugin plugin) {
            // JavaPlugin.init looks for parts of a real server.
            Map<String, Object> fields =
                    Map.of("server", Bukkit.getServer(), "dataFolder", dataFolder.toFile(), "logger", logger);
            fields.forEach((name, value) -> {
                try {
                    Field field = JavaPlugin.class.getDeclaredField(name);
                    field.setAccessible(true);
                    field.set(plugin, value);
                } catch (ReflectiveOperationException e) {
                    throw new IllegalStateException(e);
                }
            });
        }

        @Override public PluginMeta getConfiguration() { return null; }
        @Override public JavaPlugin getPlugin() { return null; }
        @Override public PluginClassLoaderGroup getGroup() { return null; }
    }

    /** The objects of this class that the plugin holds, directly or through its own objects. */
    private static List<Object> held(String simpleName) throws IllegalAccessException {
        List<Object> found = new ArrayList<>();
        Set<Object> seen = Collections.newSetFromMap(new IdentityHashMap<>());
        Deque<Object> left = new ArrayDeque<>(List.of(plugin));
        while (!left.isEmpty()) {
            Object at = left.poll();
            if (!seen.add(at)) continue;
            if (at.getClass().getSimpleName().equals(simpleName)) found.add(at);
            if (at instanceof Collection<?> many) many.stream().filter(Objects::nonNull).forEach(left::add);
            for (Class<?> type = at.getClass(); type != null && type.getName().startsWith("net.krz.skriptts");
                    type = type.getSuperclass()) {
                for (Field field : type.getDeclaredFields()) {
                    if (field.getType().isPrimitive() || Modifier.isStatic(field.getModifiers())) continue;
                    field.setAccessible(true);
                    if (field.get(at) != null) left.add(field.get(at));
                }
            }
        }
        return found;
    }

    /** Takes a field away, so that whoever needs it fails, and the log says so. */
    private static void breakField(String className, String field) throws ReflectiveOperationException {
        List<Object> objects = held(className);
        check("the plugin holds one " + className, objects.size(), 1);
        for (Object object : objects) {
            Field broken = object.getClass().getDeclaredField(field);
            broken.setAccessible(true);
            broken.set(object, null);
        }
    }

    private static Object variable(String name) {
        return variables().get(name);
    }

    private static Variables variables() {
        try {
            return (Variables) held("Variables").getFirst();
        } catch (IllegalAccessException e) {
            throw new IllegalStateException(e);
        }
    }

    // --- scripts -----------------------------------------------------------

    private static String id(String addon, String name) {
        return "skript-ts-" + addon + ":" + name;
    }

    private static Map<String, Object> text(String value) {
        return Map.of("kind", "string", "value", value);
    }

    private static Map<String, Object> expression(String addon, String name, Map<String, Object> args) {
        return Map.of("kind", "extExpr", "id", id(addon, name), "args", args);
    }

    private static Map<String, Object> statement(String addon, String name, Map<String, Object> args) {
        return Map.of("kind", "extStmt", "id", id(addon, name), "args", args);
    }

    /** Sets a variable to the texts and the values of the parts. */
    private static Map<String, Object> note(String variable, Object... parts) {
        return Map.of("kind", "setVar", "variable", Map.of("kind", "variable", "name", variable),
                "value", Map.of("kind", "format", "parts", List.of(parts)));
    }

    private static Map<String, Object> onLoad(List<?> body) {
        return Map.of("kind", "event", "event", "load", "body", body);
    }

    private static Map<String, Object> on(String addon, String event, Object... body) {
        return Map.of("kind", "extEvent", "id", id(addon, event), "args", Map.of(), "body", List.of(body));
    }

    private static void writeScript(Path dataFolder, Object... tops) throws IOException {
        writeScript(dataFolder, "all", Map.of(), tops);
    }

    private static void writeScript(Path dataFolder, String name, Map<String, Object> pluginApis, Object... tops)
            throws IOException {
        Path file = dataFolder.resolve("scripts/" + name + ".ir.json");
        Files.createDirectories(file.getParent());
        String body = Json.write(List.of(tops));
        Map<String, String> extensions = new TreeMap<>();
        Matcher id = Pattern.compile("\"id\":\"([a-z-]+):").matcher(body);
        while (id.find()) extensions.put(id.group(1), "1.0.0");
        Files.writeString(file, "{\"kind\":\"script\",\"body\":" + body
                + ",\"extensions\":" + Json.write(extensions) + ",\"pluginApis\":" + Json.write(pluginApis) + "}");
    }

    /** What was done since the last call. */
    private static List<String> doneNow() {
        List<String> now = List.copyOf(done);
        done.clear();
        return now;
    }

    private static void checkAll(Path dataFolder) throws Exception {
        Map<String, Object> timeLeft = expression("timers", "timerTimeLeft", Map.of("name", text("t")));
        Map<String, Object> dataSource = expression("database", "dataSource",
                Map.of("url", text("mysql://host/db?user=u&password=secret")));
        writeScript(dataFolder,
                // An addon answers a script that uses it from the first statement on.
                onLoad(List.of(
                        statement("files", "fileWrite", Map.of("path", text("a.txt"), "text", text("hello"))),
                        note("files", expression("files", "fileContents", Map.of("path", text("a.txt")))),
                        statement("timers", "timerCreate",
                                Map.of("id", "t", "seconds", Map.of("kind", "number", "value", 3))),
                        note("timers", timeLeft),
                        note("database", dataSource),
                        statement("websockets", "wsSend", Map.of("id", "nobody", "message", text("x"))),
                        statement("http", "httpFetch", Map.of("id", "h", "url", text("ftp://x"))),
                        statement("cloudflare", "cfD1Query",
                                Map.of("id", "c", "handle", "unset", "sql", text("select 1"))),
                        note("rows::name::1", "old"),
                        note("rows::name::2", "old"),
                        Map.of("kind", "extStmt", "id", "probe:store", "args", Map.of(
                                "text", Map.of("kind", "format", "parts", List.of("a = ",
                                        Map.of("kind", "number", "value", 2), " and b = ", dataSource)),
                                "into", Map.of("kind", "variable", "name", "rows"))))),
                on("http", "httpResponse", note("http", expression("http", "httpError", Map.of()))),
                on("cloudflare", "cfResponse", note("cloudflare", expression("cloudflare", "cfError", Map.of()))),
                on("timers", "timerTick", note("tick", timeLeft)));
        plugin = new SkriptTsPlugin();

        plugin.onEnable();
        check("enabling", doneNow(), List.of(
                "serve SkriptTsApi",
                "listen: SkriptTsPlugin",
                "every 10 ticks: SkriptTsPlugin",
                "every 10 ticks: WorldMigrations",
                "log: skript-ts engine enabled"));

        // What a plugin of somebody else gets is all that the addons have, too.
        api.register(new ExtensionsTest.NamedPlugin("Probe"), "probe", "1.0.0").statement("store", call -> {
            Template text = call.template("text");
            probed.add(text.join("?"));
            probed.addAll(text.parameters());
            probed.add(((RuntimeValue) text.values().get(1)).typeName());
            Map<String, Object> entries = new HashMap<>();
            entries.put("Name::1", "first");
            entries.put("count::1", 7);
            entries.put("nothing::1", null);
            entries.put("007::1.0", "seven");
            call.variable("into").setWithEntries(1, entries);
        });
        check("a plugin registers", doneNow(), List.of("log: skript-ts: extension 'probe' 1.0.0 registered by Probe"));

        tick(null);
        check("the first load waits for the first tick", doneNow(), List.of(
                "every 20 ticks: Timers",
                "log: Loaded 1 script(s), 4 top-level structure(s)",
                "log: No WebSocket connection registered for nobody",
                "log: HTTP request {0} failed ({1}): {2} [{3}]",
                "log: cf request {0} failed ({1}): {2}"));
        check("files answer", variable("files"), "hello");
        check("timers answer", variable("timers"), "3");
        check("databases answer", variable("database"), "mysql://host/db?user=u&password=****");
        check("a template gives its values apart from its text", probed,
                List.of("a = ? and b = ?", 2.0, "mysql://host/db?user=u&password=****", "data source"));
        check("a variable gets a value", variable("rows"), 1.0);
        check("and entries in the place of those before, under the names that scripts use",
                variables().keysWithPrefix("rows::").stream().sorted().map(name -> name + "=" + variable(name)).toList(),
                List.of("rows::7::1=seven", "rows::count::1=7.0", "rows::name::1=first"));
        tickUntil("http");
        check("HTTP answers", variable("http"), "policy");
        tickUntil("cloudflare");
        check("Cloudflare answers", variable("cloudflare"), "policy");
        tick("Timers");
        check("a timer runs", variable("tick"), "2");

        writeScript(dataFolder, onLoad(List.of(note("timers", timeLeft),
                note("prefix", expression("placeholders", "placeholderPrefix", Map.of())))));
        Files.writeString(dataFolder.resolve("reload.request"), "{}");
        tick("SkriptTsPlugin");
        check("loading again starts the addon that is new, and no other a second time", doneNow(), List.of(
                "log: skript-ts: PlaceholderAPI bridge active",
                "log: Loaded 1 script(s), 1 top-level structure(s)"));
        check("ends the timers of the scripts before", variable("timers"), "<none>");

        // Every step of the end is taken, also when those before it have failed.
        breakField("WorldMigrations", "pollTask");
        breakField("Placeholders", "expansions");
        breakField("Timers", "timers");
        breakField("Urls", "permits");
        breakField("Cloudflare", "permits");
        breakField("WebSockets", "registry");
        // A save in the background would stumble over the missing file.
        Field writer = SkriptTsPlugin.class.getDeclaredField("variablesWriter");
        writer.setAccessible(true);
        ((ExecutorService) writer.get(plugin)).submit(() -> { }).get();
        Path saved = dataFolder.resolve("variables.json");
        Files.deleteIfExists(saved);
        plugin.onDisable();
        check("disabling", doneNow(), List.of(
                "serve nothing",
                "cancel every 10 ticks: SkriptTsPlugin",
                "log: skript-ts: WorldMigrations.shutdown failed",
                "log: skript-ts: Placeholders.shutdown failed",
                "cancel every 20 ticks: Timers",
                "log: skript-ts: Timers.shutdown failed",
                "log: skript-ts: Urls.shutdown failed",
                "log: skript-ts: Cloudflare.shutdown failed",
                "log: skript-ts: WebSockets.closeAll failed"));
        check("the variables are saved", Files.exists(saved) && Files.readString(saved).contains("hello"), true);
    }

    /** A class of an addon is gone, as when the jar is replaced while the server runs. */
    private static void checkMissingClass(Path dataFolder) throws Exception {
        writeScript(dataFolder, "a", shop("number"),
                onLoad(List.of(statement("http", "httpFetch", Map.of("id", "h", "url", text("ftp://x"))))));
        writeScript(dataFolder, "b", shop("text"), onLoad(List.of(note("b", "runs"))));
        plugin = new SkriptTsPlugin();
        plugin.onEnable();
        doneNow();
        Files.writeString(dataFolder.resolve("reload.request"), "{\"buildId\":\"7\"}");
        tick("SkriptTsPlugin");
        List<String> failed = doneNow().stream().filter(line -> line.startsWith("log: Failed")).toList();
        check("an addon that cannot start costs only the script that uses it", variable("b"), "runs");
        check("the log says why", failed.isEmpty() ? null : failed.getLast(),
                "log: Failed to load a.ir.json: java.lang.NoClassDefFoundError: net/krz/skriptts/addons/Urls");
        Path status = dataFolder.resolve("reload.status");
        check("the reload is answered",
                Files.exists(status) ? Files.readString(status).replaceAll(",\"completedAt\":\\d+", "") : null,
                "{\"buildId\":\"7\",\"ok\":false,\"scripts\":1,\"structures\":1,\"failed\":[\"a.ir.json\"],\"failedHooks\":[]}");
        plugin.onDisable();
    }

    /** A plugin API that two scripts can only share when they declare the same. */
    private static Map<String, Object> shop(String returns) {
        return Map.of("shop", Map.of("plugin", "Shop", "expressions", Map.of("value",
                Map.of("args", Map.of(), "returns", returns, "call", List.of(Map.of("method", "value", "args", List.of()))))));
    }

    public static void main(String[] args) throws Exception {
        int failures = run("") + run("net.krz.skriptts.addons.Urls");
        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all plugin lifecycle checks passed");
    }

    private static int run(String missing) throws Exception {
        Path dataFolder = Files.createTempDirectory("skript-ts-lifecycle");
        try {
            Field server = Bukkit.class.getDeclaredField("server");
            server.setAccessible(true);
            URL[] classes = {PluginLifecycleTest.class.getProtectionDomain().getCodeSource().getLocation()};
            try (Loader loader = new Loader(classes, dataFolder, missing)) {
                Class<?> inside = loader.loadClass(PluginLifecycleTest.class.getName());
                var start = inside.getDeclaredMethod("start", Field.class, Path.class, boolean.class);
                start.setAccessible(true);
                return (int) start.invoke(null, server, dataFolder, missing.isEmpty());
            }
        } finally {
            try (Stream<Path> files = Files.walk(dataFolder)) {
                files.sorted(Comparator.reverseOrder()).map(Path::toFile).forEach(File::delete);
            }
        }
    }

    /** How many checks failed. */
    private static int start(Field server, Path dataFolder, boolean complete) throws Exception {
        server.set(null, server());
        logger.setUseParentHandlers(false);
        logger.addHandler(new Handler() {
            @Override
            public void publish(LogRecord record) {
                done.add("log: " + record.getMessage());
            }

            @Override public void flush() { }
            @Override public void close() { }
        });
        if (complete) checkAll(dataFolder);
        else checkMissingClass(dataFolder);
        return failures;
    }
}
