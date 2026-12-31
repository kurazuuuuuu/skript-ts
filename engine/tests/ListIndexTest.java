package net.krz.skriptts;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * Unit checks for the index of lists (VariableMap), run by
 * engine/test.sh. Without it, every list operation went through all
 * variables; what it answers must not differ from that.
 *
 * Random changes (fixed seed) are made to a VariableMap and to a
 * plain map, which is asked by the plain rules. The names and
 * indices include what the index has to treat with care: lists
 * below lists, colons next to the separator, and numbers written
 * in more than one way. Fixed cases then run list statements.
 */
public final class ListIndexTest {
    private static final int ROUNDS = 3000;
    private static final int CHANGES = 60;
    private static final String[] BASES = {
        "a", "ab", "b", "a:", "a::", "", "a::x", "a::2", "a::x::1", "a::x:", "b::1",
    };
    private static final String[] INDICES = {
        "1", "2", "3", "4", "5", "10", "0", "-1", "2.5", "x", "y", "", ":1", "x:",
        "05", "1.0", "+3", "2e0", " 4", "0x1p1", "1::1", "x::2", "x::02", "10000000000", "1e300",
    };

    private static int failures = 0;

    private static void check(boolean condition, String label) {
        if (condition) {
            System.out.println("ok - " + label);
        } else {
            failures++;
            System.out.println("FAIL - " + label);
        }
    }

    // The plain rules.

    private static List<String> keysWithPrefix(Map<String, Object> plain, String prefix) {
        return new ArrayList<>(plain.keySet().stream().filter(key -> key.startsWith(prefix)).toList());
    }

    private static int firstFree(Map<String, Object> plain, String base, int from) {
        String prefix = base + "::";
        Set<Object> used = new HashSet<>();
        for (String key : keysWithPrefix(plain, prefix)) {
            String index = key.substring(prefix.length());
            if (!index.contains("::")) used.add(Engine.decodeIndex(index));
        }
        int i = from;
        while (used.contains((double) i)) i++;
        return i;
    }

    private static String pick(Random random, String[] from) {
        return from[random.nextInt(from.length)];
    }

    private static void compareRandomChanges() {
        Random random = new Random(1);
        int different = 0;
        int aboveOne = 0;
        String example = "";
        for (int round = 0; round < ROUNDS; round++) {
            VariableMap map = new VariableMap();
            Map<String, Object> plain = new LinkedHashMap<>();
            // Half of the rounds have no odd indices, which switch parts of the index off.
            int indices = round % 2 == 0 ? INDICES.length : 14;
            for (int change = 0; change < CHANGES; change++) {
                String base = pick(random, BASES);
                String key = random.nextInt(8) == 0 ? base : base + "::" + INDICES[random.nextInt(indices)];
                String did;
                switch (random.nextInt(12)) {
                    case 0, 1, 2 -> {
                        did = "remove " + key;
                        if (map.remove(key) != plain.remove(key)) different++;
                    }
                    case 3 -> {
                        did = "set " + key + " to null";
                        map.set(key, null);
                        plain.remove(key);
                    }
                    case 4 -> {
                        did = "remove all of " + base;
                        map.removePrefix(base + "::");
                        plain.keySet().removeIf(k -> k.startsWith(base + "::"));
                    }
                    case 5, 6, 7 -> {
                        did = "append to " + base;
                        int free = firstFree(plain, base, 1);
                        if (map.firstFree(base, 1) != free) different++;
                        map.set(base + "::" + free, change);
                        plain.put(base + "::" + free, change);
                    }
                    default -> {
                        did = "set " + key;
                        map.set(key, change);
                        plain.put(key, change);
                    }
                }
                String asked = pick(random, BASES);
                int from = 1 + random.nextInt(4);
                int free = firstFree(plain, asked, from);
                if (free > from) aboveOne++;
                boolean same = map.keysWithPrefix("").equals(new ArrayList<>(plain.keySet()))
                        && map.keysWithPrefix(asked + "::").equals(keysWithPrefix(plain, asked + "::"))
                        && map.firstFree(asked, from) == free
                        && map.entries().equals(plain.entrySet())
                        && map.size() == plain.size();
                if (!same) {
                    different++;
                    if (example.isEmpty()) example = ", first in " + plain.keySet() + " after: " + did + ", asked " + asked;
                }
            }
        }
        check(different == 0, ROUNDS * CHANGES + " random changes leave the same lists as without the index ("
                + different + " differ" + example + ")");
        check(aboveOne > 1000, "the random lists have entries to skip (" + aboveOne + ")");
    }

    // Statements, as the emitter writes them.

    private static Map<String, Object> number(double value) {
        return Map.of("kind", "number", "value", value);
    }

    private static Map<String, Object> list(boolean local, String name) {
        return Map.of("kind", local ? "localVariableList" : "variableList", "name", name);
    }

    private static Map<String, Object> append(Map<String, Object> list, double value) {
        return Map.of("kind", "listAdd", "list", list, "value", number(value));
    }

    private static String entries(Engine engine, Engine.Store store, String name) {
        return engine.listEntries(store, name).toString();
    }

    private static void runStatements(Path dir, boolean local) throws Exception {
        String where = local ? "local: " : "global: ";
        Logger logger = Logger.getLogger("ListIndexTest");
        logger.setLevel(Level.SEVERE);
        Engine engine = new Engine(new Variables(dir.resolve(local + ".json"), logger, save -> { }), logger);
        Engine.Ctx ctx = new Engine.Ctx();
        Engine.Store store = local ? Engine.localStore(ctx) : engine.globalStore();
        Map<String, Object> scores = list(local, "Scores");

        engine.execRange(List.of(append(scores, 10), append(scores, 20), append(scores, 30)), 0, ctx, () -> { });
        check(entries(engine, store, "scores").equals("[1.0=10.0, 2.0=20.0, 3.0=30.0]"),
                where + "appending counts up, whatever the case of the name");
        store.set("scores::2", null);
        engine.execRange(List.of(append(scores, 40), append(scores, 50)), 0, ctx, () -> { });
        check(entries(engine, store, "SCORES").equals("[1.0=10.0, 2.0=40.0, 3.0=30.0, 4.0=50.0]"),
                where + "appending fills the hole first");
        store.set("scores::name", 1.0);
        store.set("scores::4::deep", 2.0);
        store.set("scores2::1", 3.0);
        check(entries(engine, store, "scores").equals("[name=1.0, 1.0=10.0, 2.0=40.0, 3.0=30.0, 4.0=50.0]"),
                where + "text indices come first, other lists and lists below are left out");
        check(entries(engine, store, "scores::4").equals("[deep=2.0]"), where + "a list below a list");

        // Each pass appends, and the first one deletes an entry ahead.
        store.set("loop::1", 1.0);
        store.set("loop::2", 2.0);
        store.set("loop::3", 3.0);
        Map<String, Object> loop = list(local, "loop");
        engine.execRange(List.of(Map.of("kind", "loopList", "list", loop, "body", List.of(
                Map.of("kind", "listRemove", "list", loop, "value", number(2)), append(loop, 9)))), 0, ctx, () -> { });
        check(entries(engine, store, "loop").equals("[1.0=1.0, 2.0=9.0, 3.0=3.0, 4.0=9.0, 5.0=9.0]"),
                where + "a loop runs over the entries it started with (" + entries(engine, store, "loop") + ")");

        store.removePrefix("scores::");
        check(entries(engine, store, "scores").equals("[]") && entries(engine, store, "scores2").equals("[1.0=3.0]"),
                where + "deleting a list leaves the others");
        engine.execRange(List.of(append(scores, 60)), 0, ctx, () -> { });
        check(entries(engine, store, "scores").equals("[1.0=60.0]"), where + "a deleted list starts at 1 again");
    }

    /** An entry that could not be read keeps its index, and other spellings of a number take it. */
    private static void loadFile(Path dir) throws Exception {
        Path file = dir.resolve("stored.json");
        Files.writeString(file, "{\"l::1\":1,\"l::2\":{\"__location\":true},\"m::01\":1,\"m::2.0\":1}");
        Logger logger = Logger.getLogger("ListIndexTest");
        Variables variables = new Variables(file, logger, save -> { });
        variables.load();
        Engine engine = new Engine(variables, logger);
        Engine.Ctx ctx = new Engine.Ctx();
        engine.execRange(List.of(append(list(false, "l"), 5), append(list(false, "m"), 5)), 0, ctx, () -> { });
        check(variables.isUnread("l::2") && variables.get("l::3") != null, "appending passes an entry that was not read");
        check(variables.get("m::3") != null, "appending passes indices written in another way");
    }

    public static void main(String[] args) throws Exception {
        compareRandomChanges();
        Path dir = Files.createTempDirectory("skript-ts-list-test");
        runStatements(dir, false);
        runStatements(dir, true);
        loadFile(dir);

        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all list index checks passed");
    }
}
