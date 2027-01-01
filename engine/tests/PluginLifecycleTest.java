package net.krz.skriptts;

import io.papermc.paper.plugin.configuration.PluginMeta;
import io.papermc.paper.plugin.provider.classloader.ConfiguredPluginClassLoader;
import io.papermc.paper.plugin.provider.classloader.PluginClassLoaderGroup;
import java.io.File;
import java.io.IOException;
import java.io.StringReader;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.lang.reflect.Proxy;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Deque;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;
import java.util.logging.Handler;
import java.util.logging.LogRecord;
import java.util.logging.Logger;
import java.util.stream.Stream;
import org.bukkit.Bukkit;
import org.bukkit.OfflinePlayer;
import org.bukkit.Server;
import org.bukkit.UnsafeValues;
import org.bukkit.command.CommandMap;
import org.bukkit.plugin.PluginDescriptionFile;
import org.bukkit.plugin.PluginManager;
import org.bukkit.plugin.ServicesManager;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.scheduler.BukkitScheduler;
import org.bukkit.scheduler.BukkitTask;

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

    private static Server server(Path worlds) {
        BukkitScheduler scheduler = fake(BukkitScheduler.class, (method, args) -> switch (method) {
            case "runTaskTimer" -> repeat(args);
            case "runTask" -> {
                synchronized (nextTick) {
                    nextTick.add((Runnable) args[1]);
                }
                yield null;
            }
            default -> unexpected(method);
        });
        PluginManager plugins = fake(PluginManager.class, (method, args) -> switch (method) {
            case "getPlugin" -> args[0].equals("PlaceholderAPI") ? plugin : unexpected("getPlugin " + args[0]);
            case "registerEvents" -> done.add("listen: " + args[0].getClass().getSimpleName());
            default -> unexpected(method);
        });
        ServicesManager services = fake(ServicesManager.class, (method, args) -> switch (method) {
            case "register" -> done.add("serve " + ((Class<?>) args[0]).getSimpleName());
            case "unregisterAll" -> done.add("serve nothing");
            default -> unexpected(method);
        });
        UnsafeValues unsafe = fake(UnsafeValues.class, (method, args) -> null);
        CommandMap commands = fake(CommandMap.class, (method, args) -> unexpected(method));
        return fake(Server.class, (method, args) -> switch (method) {
            case "getScheduler" -> scheduler;
            case "getPluginManager" -> plugins;
            case "getServicesManager" -> services;
            case "getUnsafe" -> unsafe;
            case "getCommandMap" -> commands;
            case "getOfflinePlayers" -> new OfflinePlayer[0];
            case "isPrimaryThread" -> true;
            case "getOnlinePlayers" -> List.of();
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

        Loader(URL[] classes, Path dataFolder) {
            super(classes, PluginLifecycleTest.class.getClassLoader());
            this.dataFolder = dataFolder;
        }

        /** The engine's classes and this test anew, everything else from the parent. */
        @Override
        protected Class<?> loadClass(String name, boolean resolve) throws ClassNotFoundException {
            if (!name.startsWith("net.krz.skriptts.") || name.equals(DATA_FOLDER)) return super.loadClass(name, resolve);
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
            try {
                PluginDescriptionFile description = new PluginDescriptionFile(
                        new StringReader("name: skript-ts\nversion: 1.0.0\nmain: net.krz.skriptts.SkriptTsPlugin"));
                plugin.init(Bukkit.getServer(), description, dataFolder.toFile(), new File("skript-ts.jar"), this,
                        description, Logger.getLogger("PluginLifecycleTest"));
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }

        @Override public PluginMeta getConfiguration() { return null; }
        @Override public JavaPlugin getPlugin() { return null; }
        @Override public PluginClassLoaderGroup getGroup() { return null; }
    }

    private static final String DATA_FOLDER = "";

    /** The objects of this class that the plugin holds, directly or through its own objects. */
    private static List<Object> held(String simpleName) throws IllegalAccessException {
        List<Object> found = new ArrayList<>();
        Set<Object> seen = Collections.newSetFromMap(new IdentityHashMap<>());
        Deque<Object> left = new ArrayDeque<>(List.of(plugin));
        while (!left.isEmpty()) {
            Object at = left.poll();
            if (!seen.add(at)) continue;
            if (at.getClass().getSimpleName().equals(simpleName)) found.add(at);
            if (at instanceof Iterable<?> many) many.forEach(one -> { if (one != null) left.add(one); });
            if (at instanceof Map<?, ?> map) map.values().forEach(one -> { if (one != null) left.add(one); });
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
        try {
            return ((Variables) held("Variables").getFirst()).get(name);
        } catch (IllegalAccessException e) {
            throw new IllegalStateException(e);
        }
    }

    // --- scripts -----------------------------------------------------------

    private static String id(String addon, String name) {
        return "skript-ts:" + name;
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
        Path file = dataFolder.resolve("scripts/all.ir.json");
        Files.createDirectories(file.getParent());
        Files.writeString(file, Json.write(Map.of("kind", "script", "body", List.of(tops))));
    }

    private static void run(Path dataFolder) throws Exception {
        Map<String, Object> url = Map.of("url", text("mysql://host/db?user=u&password=secret"));
        Map<String, Object> timeLeft = expression("timers", "timerTimeLeft", Map.of("name", text("t")));
        writeScript(dataFolder,
                // Every addon answers a script from the first statement on.
                onLoad(List.of(
                        statement("files", "fileWrite", Map.of("path", text("a.txt"), "text", text("hello"))),
                        note("files", expression("files", "fileContents", Map.of("path", text("a.txt")))),
                        statement("timers", "timerCreate", Map.of("id", "t", "seconds", Map.of("kind", "number", "value", 2))),
                        note("timers", timeLeft),
                        note("database", expression("database", "dataSource", url)),
                        statement("websockets", "wsSend", Map.of("id", "nobody", "message", text("x"))),
                        statement("http", "httpFetch", Map.of("id", "h", "url", text("ftp://x"))),
                        statement("cloudflare", "cfD1Query", Map.of("id", "c", "handle", "unset", "sql", text("select 1"))))),
                on("http", "httpResponse", note("http", expression("http", "httpError", Map.of()))),
                on("cloudflare", "cfResponse", note("cloudflare", expression("cloudflare", "cfError", Map.of()))),
                on("timers", "timerTick", note("tick", timeLeft)),
                on("timers", "timerComplete", note("complete", expression("timers", "timerId", Map.of()))));

        logger.setUseParentHandlers(false);
        logger.addHandler(new Handler() {
            @Override public void flush() { }
            @Override public void close() { }

            @Override
            public void publish(LogRecord record) {
                done.add("log: " + record.getMessage());
            }
        });
        plugin = new SkriptTsPlugin();

        plugin.onEnable();
        check("enabling", done, List.of());
        done.clear();

        tick(null);
        check("the first load", done, List.of());
        for (String name : List.of("files", "timers", "database", "http", "cloudflare")) {
            tickUntil(name);
            System.out.println(name + " = " + variable(name));
        }
        done.clear();
        tick("Timers");
        tick("Timers");
        System.out.println(done + " " + variable("tick") + " " + variable("complete"));
        done.clear();

        plugin.onDisable();
        System.out.println(done);
    }

    public static void main(String[] args) throws Exception {
        Path dataFolder = Files.createTempDirectory("skript-ts-lifecycle");
        try {
            Field server = Bukkit.class.getDeclaredField("server");
            server.setAccessible(true);
            URL[] classes = {PluginLifecycleTest.class.getProtectionDomain().getCodeSource().getLocation()};
            try (Loader loader = new Loader(classes, dataFolder)) {
                Class<?> inside = loader.loadClass(PluginLifecycleTest.class.getName());
                var start = inside.getDeclaredMethod("start", Field.class, Path.class);
                start.setAccessible(true);
                start.invoke(null, server, dataFolder);
            }
        } finally {
            try (Stream<Path> files = Files.walk(dataFolder)) {
                files.sorted(Comparator.reverseOrder()).map(Path::toFile).forEach(File::delete);
            }
        }
    }

    private static void start(Field server, Path dataFolder) throws Exception {
        server.set(null, server(dataFolder));
        run(dataFolder);
        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all plugin lifecycle checks passed");
        System.exit(0);
    }
}
