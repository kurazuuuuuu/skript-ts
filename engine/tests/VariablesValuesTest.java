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

        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all variables value checks passed");
    }
}
