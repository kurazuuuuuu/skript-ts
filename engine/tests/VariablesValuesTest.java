package net.krz.skriptts;

import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.OfflinePlayer;
import org.bukkit.Server;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.entity.Player;
import org.bukkit.entity.Zombie;
import org.bukkit.inventory.Inventory;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFileAttributeView;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.logging.Handler;
import java.util.logging.LogRecord;
import java.util.logging.Logger;

/**
 * Unit checks for the kinds of values in variables.json, run by
 * engine/test.sh: what is not kept across a restart loses only
 * itself, with one warning per variable, and what is kept reads
 * back as the original has it (Skript 2.17.1, measured).
 */
public final class VariablesValuesTest {
    private static int failures = 0;

    private static void check(boolean condition, String label) {
        if (condition) {
            System.out.println("ok - " + label);
        } else {
            failures++;
            System.out.println("FAIL - " + label);
        }
    }

    /** A stand-in answering the given methods; any other call fails. */
    private static <T> T fake(Class<T> type, Map<String, Object> answers) {
        return type.cast(Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type}, (self, method, args) -> {
            String name = method.getName();
            if (name.equals("equals")) return self == args[0];
            if (name.equals("hashCode")) return System.identityHashCode(self);
            if (name.equals("toString")) return type.getSimpleName();
            if (!answers.containsKey(name)) throw new UnsupportedOperationException(name);
            Object answer = answers.get(name);
            return answer instanceof Answer a ? a.to(args) : answer;
        }));
    }

    private static void attempt(String label, Runnable action) {
        try {
            action.run();
        } catch (RuntimeException | StackOverflowError e) {
            check(false, label + ": " + e);
        }
    }

    private static boolean knowsWorld(Location location) {
        try {
            return location.getWorld() != null;
        } catch (IllegalArgumentException unloaded) {
            return false;
        }
    }

    private interface Answer {
        Object to(Object[] args);
    }

    public static void main(String[] args) throws Exception {
        Path file = Files.createTempDirectory("skript-ts-values-test").resolve("variables.json");
        List<String> warnings = new ArrayList<>();
        Logger logger = Logger.getLogger("VariablesValuesTest");
        logger.setUseParentHandlers(false);
        logger.addHandler(new Handler() {
            @Override public void publish(LogRecord record) { warnings.add(record.getMessage()); }
            @Override public void flush() { }
            @Override public void close() { }
        });

        UUID id = UUID.randomUUID();
        Player before = fake(Player.class, Map.of("getUniqueId", id));
        Player online = fake(Player.class, Map.of("getUniqueId", id));
        OfflinePlayer offline = fake(OfflinePlayer.class, Map.of("getUniqueId", id));
        Block block = fake(Block.class, Map.of(
                "getWorld", fake(World.class, Map.of("getName", "world")), "getX", 1, "getY", -60, "getZ", 3));
        World world = fake(World.class, Map.of(
                "getName", "world",
                "getBlockAt", (Answer) at -> at[0].equals(1) && at[1].equals(-60) && at[2].equals(3) ? block : null));
        Player[] connected = {null};
        Field server = Bukkit.class.getDeclaredField("server");
        server.setAccessible(true);
        server.set(null, fake(Server.class, Map.of(
                "getPlayer", (Answer) a -> a[0].equals(id) ? connected[0] : null,
                "getOfflinePlayer", (Answer) a -> a[0].equals(id) ? offline : null,
                "getWorld", (Answer) a -> a[0].equals("world") ? world : null)));

        Variables vars = new Variables(file, logger);
        vars.set("first", "x");
        vars.set("mob", fake(Zombie.class, Map.of()));
        for (int i = 1; i <= 3; i++) vars.set("mobs::" + i, fake(Zombie.class, Map.of()));
        vars.set("menu", fake(Inventory.class, Map.of()));
        vars.set("odd", new Object());
        vars.set("nowhere", new Location(world, Double.NaN, 0, 0));
        vars.set("player", before);
        vars.set("list::player", before);
        vars.set("world", world);
        vars.set("block", block);
        vars.set("nan", Double.NaN);
        vars.set("inf", Double.POSITIVE_INFINITY);
        vars.set("neginf", Double.NEGATIVE_INFINITY);
        vars.set("last", 5.0);
        for (String name : List.of("{mob}", "{mobs::*}", "{menu}", "{odd}", "{nowhere}")) {
            long count = warnings.stream().filter(w -> w.contains(name)).count();
            check(count == 1, name + " is reported once over many saves (got " + count + ")");
        }
        check(warnings.size() == 5, "nothing else is reported (got " + warnings + ")");

        Variables loaded = new Variables(file, logger);
        loaded.load();
        check("x".equals(loaded.get("first")) && Double.valueOf(5).equals(loaded.get("last")),
                "values around the unsavable ones are kept");
        for (String key : List.of("mob", "mobs::1", "menu", "odd", "nowhere")) {
            check(loaded.get(key) == null, key + " is not kept");
        }
        check(loaded.keysWithPrefix("mobs::").isEmpty(), "nor does a list keep its index");
        check(loaded.get("player") == offline && loaded.get("list::player") == offline,
                "a player comes back as an offline player");
        connected[0] = online;
        check(loaded.get("player") == online && loaded.get("list::player") == online,
                "and is the connected player while online");
        check(vars.get("player") == online, "a player who reconnected is the new connection");
        check(loaded.get("world") == world, "a world is kept");
        check(loaded.get("block") == block, "a block is kept");
        check(loaded.get("nan") instanceof Double d && d.isNaN(), "NaN is kept");
        check(Double.valueOf(Double.POSITIVE_INFINITY).equals(loaded.get("inf"))
                && Double.valueOf(Double.NEGATIVE_INFINITY).equals(loaded.get("neginf")), "the infinities are kept");

        // Entries that cannot be read lose only themselves, too.
        warnings.clear();
        Files.writeString(file, "{\"a\":{\"__player\":true,\"uuid\":\"broken\"},"
                + "\"list::1\":{\"__world\":true,\"name\":\"gone\"},\"b\":2}");
        loaded.load();
        check(Double.valueOf(2).equals(loaded.get("b")), "an unreadable entry does not hide the next one");
        check(warnings.size() == 1 && warnings.get(0).contains("{a}"), "and is reported (got " + warnings + ")");
        check(loaded.keysWithPrefix("list::").isEmpty(), "a world that is gone leaves no empty entry");

        // A worldless location (world written as "") comes back
        // worldless instead of vanishing (issue #283).
        String worldless = "{\"__location\":true,\"world\":\"\",\"x\":1.5,\"y\":2,\"z\":3,\"yaw\":10,\"pitch\":20}";
        Files.writeString(file, "{\"wl\":" + worldless + "}");
        loaded.load();
        check(loaded.get("wl") instanceof Location wl && wl.getWorld() == null
                        && wl.getX() == 1.5 && wl.getYaw() == 10f && wl.getPitch() == 20f,
                "a worldless location is kept across a restart: " + loaded.get("wl"));
        check("x: 1.5, y: 2, z: 3, yaw: 10, pitch: 20"
                        .equals(Texts.stringify(new Location(null, 1.5, 2, 3, 10, 20))),
                "a worldless location prints without a world: "
                        + Texts.stringify(new Location(null, 1.5, 2, 3, 10, 20)));

        // ... and stay in the file until a script says otherwise.
        String gone = "{\"__world\":true,\"name\":\"gone\"}";
        String goneLocation = "{\"__location\":true,\"world\":\"gone\",\"x\":1.5,\"y\":2,\"z\":3,\"yaw\":0,\"pitch\":0}";
        String broken = "{\"__player\":true,\"uuid\":\"broken\"}";
        Files.writeString(file, "{\"broken\":" + broken + ",\"home\":" + goneLocation + ",\"set\":" + gone
                + ",\"deleted\":" + gone + ",\"added\":" + gone + ",\"list::1\":" + gone + ",\"all::1\":" + gone
                + ",\"at::steve\":" + gone + "}");
        loaded.load();
        check(loaded.isUnread("list::1") && !loaded.isUnread("list::2"), "an unread entry is known as such");
        loaded.set("other", 1.0);
        for (String entry : List.of("\"broken\":" + broken, "\"home\":" + goneLocation, "\"list::1\":" + gone)) {
            check(Files.readString(file).contains(entry), "a save writes back unchanged: " + entry);
        }
        loaded.set("set", "new");
        loaded.set("deleted", null);
        loaded.add("added", 2);
        loaded.removePrefix("all::");
        loaded.migratePlayerNameKeys(Map.of("steve", id.toString()));
        String text = Files.readString(file);
        check(text.contains("\"set\":\"new\"") && text.indexOf("\"set\"") == text.lastIndexOf("\"set\""),
                "setting a variable replaces its unread entry");
        check(text.contains("\"added\":2") && text.indexOf("\"added\"") == text.lastIndexOf("\"added\""),
                "so does adding to it");
        check(!text.contains("\"deleted\"") && !text.contains("\"all::1\""), "deleting removes it");
        check(text.contains("\"at::" + id + "\":" + gone) && !text.contains("at::steve"),
                "an unread entry moves to the player's UUID key like the others");

        // A number beyond double, as in a file edited by hand: valid JSON, but read as infinity.
        String far = "{\"__location\":true,\"world\":\"%s\",\"x\":1e999,\"y\":-1e999,\"z\":3,\"yaw\":0,\"pitch\":0}";
        Files.writeString(file, "{\"far\":" + far.formatted("gone") + ",\"near\":" + far.formatted("world")
                + ",\"plain\":1e999,\"nested\":{\"a\":[1e999]},\"b\":2}");
        attempt("loading infinite numbers", loaded::load);
        attempt("saving infinite numbers", () -> loaded.set("other", 1.0));
        text = Files.readString(file);
        check(loaded.get("b") != null && text.contains("\"other\":1"), "they stop neither the load nor the save");
        check(text.contains("\"far\":" + far.formatted("gone")) && text.contains("\"near\":" + far.formatted("world"))
                && text.contains("\"nested\":{\"a\":[1e999]}"), "and are kept: " + text.strip());
        check(loaded.get("near") instanceof Location l && l.getX() == Double.POSITIVE_INFINITY
                && Double.valueOf(Double.POSITIVE_INFINITY).equals(loaded.get("plain")), "and read as infinity");

        // Half of an emoji, which text functions can leave behind, is not valid UTF-8.
        String half = "a\uD83D", halves = "\uD83D\u0001\uD83D\uD83D\uDE00\uDE00";
        attempt("saving half a character", () -> {
            loaded.set("half", half);
            loaded.set("halves", halves);
            loaded.set("keys::" + half, "x");
        });
        loaded.load();
        check(half.equals(loaded.get("half")) && halves.equals(loaded.get("halves"))
                && "x".equals(loaded.get("keys::" + half)), "half a character is saved and read back");
        loaded.removePrefix("");

        // Nested too deeply to be read or written.
        List<Object> endless = new ArrayList<>();
        endless.add(endless);
        attempt("saving an endless value", () -> {
            loaded.set("endless", endless);
            loaded.set("beside", 1.0);
        });
        check(Files.readString(file).equals("{\"beside\":1}\n"), "an endless value loses only itself");
        String deep = "[".repeat(200_000);
        for (String copy : List.of("{\"a\":" + deep, "{\"a\":8}")) {
            Path dir = Files.createTempDirectory("skript-ts-deep-test");
            Path deepFile = dir.resolve("variables.json");
            Files.writeString(deepFile, "{\"a\":" + deep);
            Files.writeString(dir.resolve("variables.json.tmp"), copy);
            Variables fresh = new Variables(deepFile, logger);
            attempt("loading a file nested too deeply", fresh::load);
            fresh.set("b", 1.0);
            check((fresh.get("a") != null) == copy.endsWith("8}") && Files.readString(deepFile).contains("\"b\":1")
                    && Files.exists(dir.resolve("variables.json.unreadable")),
                    "a file nested too deeply is treated like any unreadable one");
        }

        // If loading fails in a way nobody thought of, the plugin is
        // disabled, which saves: the file must survive that.
        String precious = "{\"precious\":1,\"w\":" + gone.replace("gone", "crash") + "}\n";
        Files.writeString(file, precious);
        Object working = server.get(null);
        server.set(null, fake(Server.class, Map.of("getWorld", (Answer) a -> { throw new LinkageError("test"); })));
        Variables failed = new Variables(file, logger);
        try {
            failed.load();
            check(false, "(the load fails)");
        } catch (LinkageError expected) {
            failed.save();
        }
        server.set(null, working);
        check(Files.readString(file).equals(precious), "a save after a failed load leaves the file alone");
        // From here on the older store is loaded again, as a
        // restarted plugin loads its store: it is the file's newest
        // store again, and may write.
        loaded.load();

        // A location whose world was unloaded and is forgotten.
        boolean[] unloaded = {false};
        Location base = new Location(world, 7, 8, 9) {
            @Override public World getWorld() {
                if (unloaded[0]) throw new IllegalArgumentException("World unloaded");
                return super.getWorld();
            }
        };
        loaded.set("base", base);
        unloaded[0] = true;
        loaded.set("other", 2.0);
        loaded.set("other", 3.0);
        check(Files.readString(file).contains("\"base\":{\"__location\":true,\"world\":\"world\",\"x\":7"),
                "a location is kept after its world was unloaded");

        // The same right after a start, and for a copy in another variable.
        Files.writeString(file, "{\"start\":" + goneLocation.replace("gone", "brief") + "}");
        World[] brief = {fake(World.class, Map.of("getName", "brief"))};
        server.set(null, fake(Server.class, Map.of("getWorld", (Answer) a -> brief[0])));
        loaded.load();
        brief[0] = null;
        for (int i = 0; i < 50 && knowsWorld((Location) loaded.get("start")); i++) {
            System.gc();
            Thread.sleep(20);
        }
        check(!knowsWorld((Location) loaded.get("start")), "(the location has lost its world)");
        loaded.set("copy", loaded.get("start"));
        String kept = goneLocation.replace("gone", "brief");
        check(Files.readString(file).contains("\"start\":" + kept) && Files.readString(file).contains("\"copy\":" + kept),
                "also before the first save, and copied afterwards");

        // Saving replaces the file; the old one stays whole until then.
        Path link = file.resolveSibling("hard-link.json");
        Files.createLink(link, file);
        String old = Files.readString(file);
        loaded.set("other", 4.0);
        check(Files.readString(link).equals(old) && !Files.readString(file).equals(old),
                "a save does not write into the existing file");
        Path tmp = file.resolveSibling("variables.json.tmp");
        check(Files.notExists(tmp), "and leaves no temporary file");
        if (Files.getFileAttributeView(file, PosixFileAttributeView.class) != null) {
            Files.setPosixFilePermissions(file, PosixFilePermissions.fromString("rw-------"));
            loaded.set("other", 5.0);
            check(PosixFilePermissions.toString(Files.getPosixFilePermissions(file)).equals("rw-------"),
                    "the file keeps its permissions");
        }

        Files.writeString(tmp, "{\"other\":0}");
        loaded.load();
        check(Files.notExists(tmp), "a copy next to a readable file is dropped");

        // Killed while writing a file that cannot be replaced: the copy is complete.
        Files.writeString(file, "{\"other\":6,\"cu");
        Files.writeString(tmp, "{\"other\":6,\"cut\":7}");
        loaded.load();
        check(Double.valueOf(7).equals(loaded.get("cut")), "a half-written file is restored from the complete copy");
        check(Files.readString(file).equals("{\"other\":6,\"cut\":7}") && Files.exists(tmp),
                "at once, before any variable changes, and the copy stays until the next save");
        check(Files.readString(file.resolveSibling("variables.json.unreadable")).equals("{\"other\":6,\"cu"),
                "and the half-written file is kept as well");

        // A shutdown's write after a stuck one is the newest complete copy, so it
        // is restored before the usual one; once restored and the file whole
        // again, that copy is dropped so it cannot outrank a later write's copy.
        Path restoreDir = Files.createTempDirectory("skript-ts-restore-final-test");
        Path restoredFile = restoreDir.resolve("variables.json");
        Path finalTmp = restoreDir.resolve("variables.json.tmp-final-2");
        Path plainTmp = restoreDir.resolve("variables.json.tmp");
        Files.writeString(restoredFile, "{\"other\":6,\"cu");
        Files.writeString(plainTmp, "{\"other\":6,\"plain\":1}");
        Files.writeString(finalTmp, "{\"other\":6,\"final\":2}");
        Variables restored = new Variables(restoredFile, logger);
        restored.load();
        check(Double.valueOf(2).equals(restored.get("final")) && restored.get("plain") == null,
                "the shutdown's complete copy is restored before the usual one");
        check(Files.readString(restoredFile).equals("{\"other\":6,\"final\":2}") && Files.notExists(finalTmp),
                "and once the file is whole again that copy is dropped");
        restored.set("later", 3.0);
        Files.writeString(plainTmp, "{\"later\":3,\"written\":4}");
        Files.writeString(restoredFile, "{\"later\":3,\"wr");
        restored.load();
        check(Double.valueOf(4).equals(restored.get("written")),
                "a later cut-off write is restored from its own usual copy, not the earlier shutdown copy");

        // A file that cannot be read at all is kept under another name.
        for (String content : List.of("{\"a\":1,\"b", "", "[1]")) {
            Path dir = Files.createTempDirectory("skript-ts-unreadable-test");
            Path bad = dir.resolve("variables.json");
            Files.writeString(dir.resolve("variables.json.unreadable"), "earlier");
            Files.writeString(bad, content);
            warnings.clear();
            Variables fresh = new Variables(bad, logger);
            fresh.load();
            fresh.set("n", 1.0);
            check(Files.readString(dir.resolve("variables.json.unreadable-2")).equals(content)
                    && Files.readString(dir.resolve("variables.json.unreadable")).equals("earlier")
                    && Files.readString(bad).equals("{\"n\":1}\n"),
                    "an unreadable file is kept under a new name: '" + content + "'");
            check(warnings.size() == 1 && warnings.get(0).contains("variables.json.unreadable-2"),
                    "and the log says where (got " + warnings + ")");
        }

        // If even that fails, it is not overwritten.
        Path locked = Files.createTempDirectory("skript-ts-locked-test");
        Path bad = locked.resolve("variables.json");
        Files.writeString(bad, "{broken");
        locked.toFile().setWritable(false);
        if (!Files.isWritable(locked)) {
            Variables stuck = new Variables(bad, logger);
            stuck.load();
            stuck.set("n", 1.0);
            check(Files.readString(bad).equals("{broken"), "a file that cannot be kept elsewhere is left alone");
            Files.writeString(bad, "{}");
            stuck.load();
            stuck.set("n", 1.0);
            check(Files.readString(bad).equals("{\"n\":1}\n"), "a file in a read-only folder is still saved");
        }
        locked.toFile().setWritable(true);

        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all variables value checks passed");
    }
}
