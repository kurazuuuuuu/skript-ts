package net.krz.skriptts;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.logging.Logger;

/**
 * Unit checks for the coalesced variables.json save, run by
 * engine/test.sh. With a deferrer (the plugin passes "run on the
 * next server tick"), mutations queue one save instead of writing
 * the whole store each time: writing per mutation made a
 * 5000-entry list loop quadratic and stalled the server thread
 * for over 30 seconds (Verify run 48217847519, lists suite).
 *
 * The cases pin:
 *  - many mutations before the deferred task runs queue exactly
 *    one save and do not write the file yet;
 *  - running that task writes every mutation;
 *  - a mutation after the save queues a new one (the pending
 *    flag is cleared by the save);
 *  - a deferrer that refuses the task (the scheduler of a
 *    disabling plugin) falls back to an immediate save;
 *  - without a deferrer every mutation saves immediately.
 */
public final class VariablesSaveTest {
    private static int failures = 0;

    private static void check(boolean condition, String label) {
        if (condition) {
            System.out.println("ok - " + label);
        } else {
            failures++;
            System.out.println("FAIL - " + label);
        }
    }

    private static String read(Path file) throws Exception {
        return Files.exists(file) ? Files.readString(file) : "";
    }

    public static void main(String[] args) throws Exception {
        Path dir = Files.createTempDirectory("skript-ts-save-test");
        Logger logger = Logger.getLogger("VariablesSaveTest");

        // Deferred: tasks are collected and run by hand.
        Path file = dir.resolve("deferred.json");
        List<Runnable> queued = new ArrayList<>();
        Variables vars = new Variables(file, logger, queued::add);
        for (int i = 1; i <= 1000; i++) {
            vars.set("big::" + i, (double) i);
        }
        vars.add("total", 5);
        vars.removePrefix("big::10");
        check(queued.size() == 1, "1002 mutations queue one save (got " + queued.size() + ")");
        check(!Files.exists(file), "no write before the deferred save runs");
        queued.remove(0).run();
        String saved = read(file);
        check(saved.contains("\"big::1\":1") && saved.contains("\"big::999\":999"),
                "the deferred save writes the set entries");
        check(saved.contains("\"total\":5"), "the deferred save writes the add");
        check(!saved.contains("\"big::1000\""), "the deferred save reflects the prefix removal");

        vars.set("after", "x");
        check(queued.size() == 1, "a mutation after the save queues a new save (got " + queued.size() + ")");
        check(!read(file).contains("\"after\""), "and does not write before it runs");
        queued.remove(0).run();
        check(read(file).contains("\"after\":\"x\""), "the second deferred save writes it");

        // A refusing deferrer: save now rather than drop the change.
        Path refusedFile = dir.resolve("refused.json");
        Variables refused = new Variables(refusedFile, logger, task -> {
            throw new IllegalStateException("plugin disabled");
        });
        refused.set("k", "v");
        check(read(refusedFile).contains("\"k\":\"v\""), "a refused deferral saves immediately");
        refused.set("k2", "v2");
        check(read(refusedFile).contains("\"k2\":\"v2\""), "and keeps saving on later mutations");

        // No deferrer: every mutation saves synchronously.
        Path syncFile = dir.resolve("sync.json");
        Variables sync = new Variables(syncFile, logger);
        sync.set("a", 1.0);
        check(read(syncFile).contains("\"a\":1"), "without a deferrer a set saves immediately");

        // Memory-only keys (names starting with "-"): kept in
        // memory, never written, and changing one does not even
        // schedule a save — including a key a hand-edited file
        // already holds.
        Path memFile = dir.resolve("memory.json");
        List<Runnable> memQueued = new ArrayList<>();
        Variables mem = new Variables(memFile, logger, memQueued::add);
        mem.set("-last_place::p1", "here");
        mem.add("-counter", 3);
        check(memQueued.isEmpty(), "memory-only mutations queue no save (got " + memQueued.size() + ")");
        check(Double.valueOf(3.0).equals(mem.get("-counter")), "a memory-only value still reads back");
        mem.set("plain", 7.0);
        check(memQueued.size() == 1, "a persistent mutation after memory-only ones queues one save");
        memQueued.remove(0).run();
        String memSaved = read(memFile);
        check(memSaved.contains("\"plain\":7"), "the save writes the persistent entry");
        check(!memSaved.contains("-last_place") && !memSaved.contains("-counter"),
                "the save leaves memory-only entries out");
        Path seededFile = dir.resolve("seeded-memory.json");
        Files.writeString(seededFile, "{\"-seeded\":1,\"plain\":2}\n");
        Variables seeded = new Variables(seededFile, logger);
        seeded.load();
        seeded.save();
        check(!read(seededFile).contains("-seeded") && read(seededFile).contains("\"plain\":2"),
                "a memory-only key already in the file is dropped on the next save");

        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all variables save checks passed");
    }
}
