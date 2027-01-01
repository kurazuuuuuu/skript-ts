package net.krz.skriptts;

import org.bukkit.Location;
import org.bukkit.World;

import java.io.IOException;
import java.lang.ref.Reference;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFileAttributeView;
import java.nio.file.attribute.PosixFilePermission;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.logging.Handler;
import java.util.logging.Level;
import java.util.logging.LogRecord;
import java.util.logging.Logger;
import java.util.function.Supplier;
import net.krz.skriptts.api.RuntimeValue;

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
 *
 * With a writer (the plugin passes a thread of its own), further
 * cases pin:
 *  - the file gets the values as they were when the save started;
 *  - changes made during a write wait, and share one more write;
 *  - save(), which the plugin calls when it stops, waits for the
 *    write that is running and then writes the rest;
 *  - a write that fails is logged, and the next one has it all;
 *  - a writer that refuses the task leaves the write to the caller.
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

    /** Runs what is queued now, not what that queues again. */
    private static void tick(List<Runnable> queued) {
        List<Runnable> now = new ArrayList<>(queued);
        queued.clear();
        now.forEach(Runnable::run);
    }

    private static void writesInBackground(Path dir) throws Exception {
        Path file = dir.resolve("background.json");
        List<Runnable> ticks = new ArrayList<>();
        List<Runnable> writes = new ArrayList<>();
        Variables vars = new Variables(file, Logger.getLogger("VariablesSaveTest"), ticks::add, writes::add);
        World world = (World) Proxy.newProxyInstance(World.class.getClassLoader(), new Class<?>[] {World.class},
                (self, method, args) -> method.getName().equals("getName") ? "world" : null);
        Location place = new Location(world, 1, 2, 3);
        vars.set("n", 1.0);
        vars.set("place", place);
        tick(ticks);
        check(writes.size() == 1 && !Files.exists(file), "the tick hands the write to the writer");

        vars.set("n", 2.0);
        place.setX(9);
        tick(ticks);
        vars.set("late", "x");
        tick(ticks);
        check(writes.size() == 1 && ticks.isEmpty(), "changes during a write queue neither writes nor tasks");
        writes.remove(0).run();
        String first = read(file);
        check(first.contains("\"n\":1") && first.contains("\"x\":1") && !first.contains("late"),
                "the write has the values of its start: " + first.strip());

        check(ticks.size() == 1, "the end of the write asks for the next one");
        tick(ticks);
        check(writes.size() == 1 && ticks.isEmpty(), "which they share");
        writes.remove(0).run();
        String second = read(file);
        check(second.contains("\"n\":2") && second.contains("\"x\":9") && second.contains("\"late\":\"x\""),
                "which has the latest values");
        tick(ticks);
        check(ticks.isEmpty() && writes.isEmpty(), "without changes there is nothing more to do");

        vars.set("n", 3.0);
        vars.save();
        tick(ticks);
        check(read(file).contains("\"n\":3") && writes.isEmpty(), "save() makes the pending save unnecessary");

        boolean[] disabling = {false};
        Path disabled = dir.resolve("disabled.json");
        Variables ending = new Variables(disabled, Logger.getLogger("VariablesSaveTest"), task -> {
            if (disabling[0]) throw new IllegalStateException("plugin disabled");
            ticks.add(task);
        }, writes::add);
        ending.set("k", 1.0);
        tick(ticks);
        ending.set("k", 2.0);
        tick(ticks);
        disabling[0] = true;
        writes.remove(0).run();
        check(read(disabled).contains("\"k\":1"), "while the plugin is disabling, the writer starts no other save");
        ending.save();
        check(read(disabled).contains("\"k\":2"), "and leaves it to save()");

        Path refused = dir.resolve("refused-writer.json");
        Variables caller = new Variables(refused, Logger.getLogger("VariablesSaveTest"), ticks::add, task -> {
            throw new RejectedExecutionException();
        });
        caller.set("k", "v");
        tick(ticks);
        check(read(refused).contains("\"k\":\"v\""), "a writer that refuses leaves the write to the caller");
        caller.set("k", "w");
        tick(ticks);
        check(read(refused).contains("\"k\":\"w\""), "every time");

        Path threadless = dir.resolve("no-thread.json");
        Variables starved = new Variables(threadless, Logger.getLogger("VariablesSaveTest"), ticks::add, task -> {
            throw new OutOfMemoryError("unable to create native thread");
        });
        starved.set("k", "v");
        tick(ticks);
        check(read(threadless).contains("\"k\":\"v\""), "so does a writer that cannot start its thread");
        starved.set("k", "w");
        starved.save();
        check(read(threadless).contains("\"k\":\"w\""), "and save() does not wait for it");
    }

    /** Texts are kept from one save to the next, so after every change the file must be what a new store writes. */
    private static void writesWhatHasChanged(Path dir) throws Exception {
        World world = (World) Proxy.newProxyInstance(World.class.getClassLoader(), new Class<?>[] {World.class},
                (self, method, args) -> method.getName().equals("getName") ? "world" : null);
        Logger logger = Logger.getAnonymousLogger();
        logger.setLevel(Level.OFF);
        Location place = new Location(world, 1, 2, 3);
        Object[] choices = {
            1.0, 2.5, Double.NaN, -0.0, "a", "", "\ud800 \"é\n", true, false, place, Timespan.ofMs(50),
            // Not kept.
            new Paint.Sphere(place, 1),
        };
        String stored = "{\"gone\":{\"__location\":true,\"world\":\"gone\"},\"nothing\":null}\n";
        Path file = Files.writeString(dir.resolve("changes.json"), stored);
        List<Runnable> ticks = new ArrayList<>();
        Variables vars = new Variables(file, logger, ticks::add, Runnable::run);
        vars.load();
        vars.set("first", 1.0);
        tick(ticks);
        check(read(file).equals("{\"first\":1," + stored.substring(1)), "entries that cannot be read are written as they were: " + read(file).strip());

        Random random = new Random(1);
        int different = 0;
        for (int round = 0; round < 5000; round++) {
            for (int change = random.nextInt(4); change >= 0; change--) {
                String key = (random.nextInt(3) == 0 ? "-m" : random.nextBoolean() ? "k" : "list::") + random.nextInt(12);
                switch (random.nextInt(8)) {
                    case 0, 1 -> vars.set(key, null);
                    case 2 -> vars.add(key, 1);
                    case 3 -> place.setX(random.nextInt(9));
                    case 4 -> { if (random.nextInt(9) == 0) vars.removePrefix("list::"); }
                    default -> vars.set(key, choices[random.nextInt(choices.length)]);
                }
            }
            vars.set("round", (double) round);
            tick(ticks);
            // A new store has no texts to take over.
            Path plain = dir.resolve("plain.json");
            Variables fresh = new Variables(plain, logger, task -> { });
            for (String key : vars.keysWithPrefix("")) fresh.set(key, vars.get(key));
            fresh.save();
            String rest = read(file).substring(read(plain).length() - 2);
            if (!read(file).startsWith(read(plain).replaceFirst("}\n$", "")) || !rest.contains("\"nothing\":null")) different++;
        }
        // A location alone does not keep its world.
        Reference.reachabilityFence(world);
        check(different == 0, "5000 saves after random changes write what a new store writes (" + different + " differ)");
    }

    private static void waitsForTheWriter(Path dir) throws Exception {
        Path file = dir.resolve("stop.json");
        List<String> warnings = new ArrayList<>();
        List<Runnable> ticks = new ArrayList<>();
        ExecutorService thread = Executors.newSingleThreadExecutor();
        CountDownLatch stopping = new CountDownLatch(1);
        List<String> order = Collections.synchronizedList(new ArrayList<>());
        Variables vars = new Variables(file, loggerTo(warnings), ticks::add, write -> thread.execute(() -> {
            try {
                stopping.await();
                Thread.sleep(100);
            } catch (InterruptedException e) {
                order.add("interrupted");
            }
            // Late: save() must be waiting for this by now.
            order.add("write");
            write.run();
        }));
        vars.set("n", 1.0);
        tick(ticks);
        vars.set("n", 2.0);
        stopping.countDown();
        vars.save();
        order.add("saved");
        check(order.equals(List.of("write", "saved")), "save() waits for the running write " + order);
        check(read(file).contains("\"n\":2"), "and what it writes stays: " + read(file).strip());
        check(warnings.isEmpty(), "and a write that finishes within the bound warns about nothing: " + warnings);
        thread.shutdown();
    }

    /**
     * A write that never finishes (the writer thread is stuck
     * before it even starts writing): save() must come back within
     * its bound, must have the latest variables written by its own
     * further write, must warn once, and the stuck write must not
     * overwrite the file when it finally runs.
     */
    private static void doesNotHangOnAStuckWriter(Path dir) throws Exception {
        Path file = dir.resolve("stuck.json");
        List<String> warnings = new ArrayList<>();
        List<Runnable> ticks = new ArrayList<>();
        CountDownLatch writerStarted = new CountDownLatch(1);
        CountDownLatch releaseWriter = new CountDownLatch(1);
        ExecutorService writer = Executors.newSingleThreadExecutor(runnable -> {
            Thread thread = new Thread(runnable, "VariablesSaveTest stuck writer");
            thread.setDaemon(true);
            return thread;
        });
        Variables vars = new Variables(file, loggerTo(warnings), ticks::add, task -> writer.execute(() -> {
            writerStarted.countDown();
            try {
                releaseWriter.await();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            task.run();
        }));
        vars.saveTimeoutMillis = 300;
        vars.set("n", 1.0);
        tick(ticks);
        check(writerStarted.await(5, TimeUnit.SECONDS), "the background write started and is stuck");
        vars.set("n", 2.0);
        long started = System.nanoTime();
        vars.save();
        long elapsed = (System.nanoTime() - started) / 1_000_000;
        check(elapsed < 5_000, "save() returns while the write it waited for is stuck (" + elapsed + " ms)");
        check(read(file).equals("{\"n\":2}\n"),
                "and the latest variables are in the file: " + read(file).strip());
        check(warnings.size() == 1 && warnings.get(0).contains("did not finish within 300 ms")
                        && warnings.get(0).contains("has saved them"),
                "and warns once that the running write was abandoned and the further write saved the latest: " + warnings);
        check(warnings.size() == 1 && !warnings.get(0).contains("\"n\":2"),
                "without naming any variable or its value");
        releaseWriter.countDown();
        writer.shutdown();
        check(writer.awaitTermination(5, TimeUnit.SECONDS), "the stuck write then resumes and ends");
        Thread.sleep(100);
        check(read(file).equals("{\"n\":2}\n"),
                "without replacing the newer content with its older one: " + read(file).strip());
        check(warnings.size() == 1, "and without another warning: " + warnings);
    }

    /**
     * The further write save() makes can itself get stuck: the
     * folder is made read-only so both writes take the path that
     * writes the file itself, and the file is a FIFO nobody reads,
     * so whichever write gets there first blocks opening it. save()
     * must still return after its two bounded waits, with one
     * warning saying the latest changes may be lost. Opening the
     * FIFO for reading afterwards lets the blocked writes through:
     * each writes its content whole, one after the other under the
     * replacement lock — never the two interleaved byte by byte.
     * (cat reads the FIFO: Java's own input streams seek.)
     */
    private static void doesNotHangOnAStuckFinalWrite(Path dir) throws Exception {
        Path sub = Files.createDirectory(dir.resolve("stuck-final"));
        if (Files.getFileAttributeView(sub, PosixFileAttributeView.class) == null) {
            System.out.println("ok - the stuck further write cannot be staged without POSIX permissions");
            return;
        }
        Set<PosixFilePermission> writable = EnumSet.of(PosixFilePermission.OWNER_READ,
                PosixFilePermission.OWNER_WRITE, PosixFilePermission.OWNER_EXECUTE);
        Files.setPosixFilePermissions(sub, EnumSet.of(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_EXECUTE));
        boolean stillWritable = Files.isWritable(sub);
        Files.setPosixFilePermissions(sub, writable);
        if (stillWritable) {
            System.out.println("ok - the stuck further write cannot be staged where a read-only folder still writes (root?)");
            return;
        }
        Path file = sub.resolve("variables.json");
        Process mkfifo = new ProcessBuilder("mkfifo", file.toString()).start();
        if (mkfifo.waitFor() != 0) {
            System.out.println("ok - the stuck further write cannot be staged without mkfifo");
            return;
        }
        List<String> warnings = Collections.synchronizedList(new ArrayList<>());
        List<Runnable> ticks = new ArrayList<>();
        CountDownLatch writerStarted = new CountDownLatch(1);
        CountDownLatch releaseWriter = new CountDownLatch(1);
        ExecutorService writer = Executors.newSingleThreadExecutor(runnable -> {
            Thread thread = new Thread(runnable, "VariablesSaveTest stuck final writer");
            thread.setDaemon(true);
            return thread;
        });
        Variables vars = new Variables(file, loggerTo(warnings), ticks::add, task -> writer.execute(() -> {
            writerStarted.countDown();
            try {
                releaseWriter.await();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            task.run();
        }));
        vars.saveTimeoutMillis = 300;
        vars.set("n", 1.0);
        tick(ticks);
        check(writerStarted.await(5, TimeUnit.SECONDS), "the background write started (final write case)");
        vars.set("n", 2.0);
        Set<PosixFilePermission> readOnly = EnumSet.of(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_EXECUTE);
        Files.setPosixFilePermissions(sub, readOnly);
        byte[][] piped = new byte[1][];
        Thread reader = new Thread(() -> {
            try {
                Process cat = new ProcessBuilder("cat", file.toString()).start();
                piped[0] = cat.getInputStream().readAllBytes();
                cat.waitFor();
            } catch (IOException | InterruptedException e) {
                piped[0] = null;
                if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            }
        }, "VariablesSaveTest fifo reader");
        reader.setDaemon(true);
        try {
            releaseWriter.countDown();
            long started = System.nanoTime();
            vars.save();
            long elapsed = (System.nanoTime() - started) / 1_000_000;
            check(elapsed < 5_000, "save() returns even when its own write is stuck (" + elapsed + " ms)");
            check(elapsed >= 500, "after both bounded waits (" + elapsed + " ms)");
            check(warnings.size() == 1 && warnings.get(0).contains("did not finish within 300 ms")
                            && warnings.get(0).contains("may be lost"),
                    "and warns once that the latest changes may be lost: " + warnings);
            reader.start();
            reader.join(5_000);
            check(!reader.isAlive(), "the blocked writes then end");
        } finally {
            Files.setPosixFilePermissions(sub, EnumSet.of(PosixFilePermission.OWNER_READ,
                    PosixFilePermission.OWNER_WRITE, PosixFilePermission.OWNER_EXECUTE));
        }
        writer.shutdown();
        check(writer.awaitTermination(5, TimeUnit.SECONDS), "and the writer thread ends");
        String content = new String(piped[0] == null ? new byte[0] : piped[0], StandardCharsets.UTF_8);
        check(content.equals("{\"n\":1}\n") || content.equals("{\"n\":2}\n")
                        || content.equals("{\"n\":1}\n{\"n\":2}\n") || content.equals("{\"n\":2}\n{\"n\":1}\n"),
                "the file itself got whole contents one after another, never interleaved: " + content.strip());
    }

    /**
     * The further write save() makes after abandoning a stuck one
     * can also fail (here the file is a directory in a read-only
     * folder, so it cannot be written at all): the timeout warning
     * must not claim the latest variables were saved.
     */
    private static void doesNotClaimSuccessWhenTheFurtherWriteFails(Path dir) throws Exception {
        Path sub = Files.createDirectory(dir.resolve("final-fails"));
        if (Files.getFileAttributeView(sub, PosixFileAttributeView.class) == null) {
            System.out.println("ok - the failing further write cannot be staged without POSIX permissions");
            return;
        }
        Files.setPosixFilePermissions(sub, EnumSet.of(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_EXECUTE));
        boolean stillWritable = Files.isWritable(sub);
        Files.setPosixFilePermissions(sub, EnumSet.of(PosixFilePermission.OWNER_READ,
                PosixFilePermission.OWNER_WRITE, PosixFilePermission.OWNER_EXECUTE));
        if (stillWritable) {
            System.out.println("ok - the failing further write cannot be staged where a read-only folder still writes (root?)");
            return;
        }
        Path file = sub.resolve("variables.json");
        Files.createDirectory(file);
        List<String> warnings = Collections.synchronizedList(new ArrayList<>());
        List<Runnable> ticks = new ArrayList<>();
        CountDownLatch writerStarted = new CountDownLatch(1);
        CountDownLatch releaseWriter = new CountDownLatch(1);
        ExecutorService writer = Executors.newSingleThreadExecutor(runnable -> {
            Thread thread = new Thread(runnable, "VariablesSaveTest failing final writer");
            thread.setDaemon(true);
            return thread;
        });
        Variables vars = new Variables(file, loggerTo(warnings), ticks::add, task -> writer.execute(() -> {
            writerStarted.countDown();
            try {
                releaseWriter.await();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            task.run();
        }));
        vars.saveTimeoutMillis = 300;
        vars.set("n", 1.0);
        tick(ticks);
        check(writerStarted.await(5, TimeUnit.SECONDS), "the background write started (failing further write case)");
        vars.set("n", 2.0);
        Files.setPosixFilePermissions(sub,
                EnumSet.of(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_EXECUTE));
        try {
            vars.save();
            check(warnings.stream().anyMatch(w -> w.contains("did not succeed either") && w.contains("may be lost")),
                    "the warning says the further write did not succeed and changes may be lost: " + warnings);
            check(warnings.stream().noneMatch(w -> w.contains("has saved them")),
                    "and nowhere claims the latest variables were saved: " + warnings);
        } finally {
            releaseWriter.countDown();
            Files.setPosixFilePermissions(sub, EnumSet.of(PosixFilePermission.OWNER_READ,
                    PosixFilePermission.OWNER_WRITE, PosixFilePermission.OWNER_EXECUTE));
        }
        writer.shutdown();
        check(writer.awaitTermination(5, TimeUnit.SECONDS), "and the abandoned writer thread ends");
    }

    /**
     * Once a save() wait has timed out and no write has succeeded
     * since, the next save() must not wait the full bound again:
     * while stopping, every variable change calls save(), so a
     * full bound per change adds up. The further write is made to
     * fail fast (the file is a directory in a read-only folder),
     * so no write ever succeeds and the short bound must apply.
     */
    private static void secondSaveWaitsBrieflyAfterATimeout(Path dir) throws Exception {
        Path sub = Files.createDirectory(dir.resolve("second-save"));
        if (Files.getFileAttributeView(sub, PosixFileAttributeView.class) == null) {
            System.out.println("ok - the second save case cannot be staged without POSIX permissions");
            return;
        }
        Files.setPosixFilePermissions(sub, EnumSet.of(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_EXECUTE));
        boolean stillWritable = Files.isWritable(sub);
        Files.setPosixFilePermissions(sub, EnumSet.of(PosixFilePermission.OWNER_READ,
                PosixFilePermission.OWNER_WRITE, PosixFilePermission.OWNER_EXECUTE));
        if (stillWritable) {
            System.out.println("ok - the second save case cannot be staged where a read-only folder still writes (root?)");
            return;
        }
        Path file = sub.resolve("variables.json");
        Files.createDirectory(file);
        List<String> warnings = Collections.synchronizedList(new ArrayList<>());
        List<Runnable> ticks = new ArrayList<>();
        CountDownLatch writerStarted = new CountDownLatch(1);
        CountDownLatch releaseWriter = new CountDownLatch(1);
        ExecutorService writer = Executors.newSingleThreadExecutor(runnable -> {
            Thread thread = new Thread(runnable, "VariablesSaveTest second save writer");
            thread.setDaemon(true);
            return thread;
        });
        Variables vars = new Variables(file, loggerTo(warnings), ticks::add, task -> writer.execute(() -> {
            writerStarted.countDown();
            try {
                releaseWriter.await();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            task.run();
        }));
        vars.saveTimeoutMillis = 300;
        vars.stuckSaveTimeoutMillis = 100;
        vars.set("n", 1.0);
        tick(ticks);
        check(writerStarted.await(5, TimeUnit.SECONDS), "the background write started and is stuck (second save case)");
        vars.set("n", 2.0);
        Files.setPosixFilePermissions(sub,
                EnumSet.of(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_EXECUTE));
        try {
            long started = System.nanoTime();
            vars.save();
            long firstElapsed = (System.nanoTime() - started) / 1_000_000;
            check(firstElapsed >= 250 && firstElapsed < 5_000,
                    "the first save() waits its bound for the stuck write (" + firstElapsed + " ms)");
            check(warnings.stream().anyMatch(w -> w.contains("did not finish within 300 ms")),
                    "and warns that the wait timed out: " + warnings);

            vars.set("n", 3.0);
            tick(ticks);
            vars.saveTimeoutMillis = 3_000;
            started = System.nanoTime();
            vars.save();
            long secondElapsed = (System.nanoTime() - started) / 1_000_000;
            check(secondElapsed < 1_500,
                    "the second save(), with no write successful since, waits only briefly (" + secondElapsed + " ms)");
            check(warnings.stream().anyMatch(w -> w.contains("did not finish within 100 ms")),
                    "and its warning names the short bound: " + warnings);
        } finally {
            releaseWriter.countDown();
            Files.setPosixFilePermissions(sub, EnumSet.of(PosixFilePermission.OWNER_READ,
                    PosixFilePermission.OWNER_WRITE, PosixFilePermission.OWNER_EXECUTE));
        }
        writer.shutdown();
        check(writer.awaitTermination(5, TimeUnit.SECONDS), "and the abandoned writer threads end");
    }

    /**
     * A successful write ends the short waits: once one has
     * landed, save() waits its full bound again.
     */
    private static void saveWaitsFullyAgainAfterASuccessfulWrite(Path dir) throws Exception {
        Path file = dir.resolve("recovers.json");
        List<String> warnings = Collections.synchronizedList(new ArrayList<>());
        List<Runnable> ticks = new ArrayList<>();
        CountDownLatch writerStarted = new CountDownLatch(1);
        CountDownLatch releaseWriter = new CountDownLatch(1);
        ExecutorService writer = Executors.newSingleThreadExecutor(runnable -> {
            Thread thread = new Thread(runnable, "VariablesSaveTest recovering writer");
            thread.setDaemon(true);
            return thread;
        });
        Variables vars = new Variables(file, loggerTo(warnings), ticks::add, task -> writer.execute(() -> {
            writerStarted.countDown();
            try {
                releaseWriter.await();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            task.run();
        }));
        vars.saveTimeoutMillis = 300;
        vars.stuckSaveTimeoutMillis = 100;
        vars.set("n", 1.0);
        tick(ticks);
        check(writerStarted.await(5, TimeUnit.SECONDS), "the background write started and is stuck (recovery case)");
        vars.set("n", 2.0);
        try {
            vars.save();
            check(read(file).equals("{\"n\":2}\n"), "the first save() times out and its own write lands: " + read(file).strip());

            vars.set("n", 3.0);
            tick(ticks);
            vars.saveTimeoutMillis = 600;
            long started = System.nanoTime();
            vars.save();
            long elapsed = (System.nanoTime() - started) / 1_000_000;
            check(elapsed >= 500 && elapsed < 5_000,
                    "after that success the next save() waits its full bound again (" + elapsed + " ms)");
            check(warnings.stream().anyMatch(w -> w.contains("did not finish within 600 ms")),
                    "and its warning names the full bound: " + warnings);
            check(read(file).equals("{\"n\":3}\n"), "and its own write lands again: " + read(file).strip());
        } finally {
            releaseWriter.countDown();
        }
        writer.shutdown();
        check(writer.awaitTermination(5, TimeUnit.SECONDS), "and the abandoned writer threads end");
        check(read(file).equals("{\"n\":3}\n"),
                "without an abandoned write replacing it afterwards: " + read(file).strip());
    }

    private static Logger loggerTo(List<String> warnings) {
        Logger logger = Logger.getAnonymousLogger();
        logger.setUseParentHandlers(false);
        logger.addHandler(new Handler() {
            @Override public void publish(LogRecord record) { warnings.add(record.getMessage()); }
            @Override public void flush() { }
            @Override public void close() { }
        });
        return logger;
    }

    /** A value of a plugin whose own methods do not work. */
    private record Broken(Supplier<String> answer) implements RuntimeValue {
        @Override public String display() { return answer.get(); }
        @Override public String typeName() { return answer.get(); }
    }

    private static void savesBesideBrokenValues(Path dir) throws Exception {
        Map<String, Supplier<String>> answers = Map.of(
                "exception", () -> { throw new IllegalStateException("closed"); },
                "error", () -> { throw new NoSuchMethodError("gone"); },
                "nothing", () -> null);
        for (String kind : answers.keySet()) {
            Broken broken = new Broken(answers.get(kind));
            List<String> warnings = new ArrayList<>();
            List<Runnable> ticks = new ArrayList<>();
            Path file = dir.resolve("broken-" + kind + ".json");
            Variables vars = new Variables(file, loggerTo(warnings), ticks::add, Runnable::run);
            vars.set("value", broken);
            vars.set("other", 1.0);
            try {
                tick(ticks);
            } catch (RuntimeException | Error e) {
                check(false, "a value cannot stop the save: " + e);
            }
            check(read(file).equals("{\"other\":1}\n"), kind + ": the other variables are saved");
            check(warnings.size() == 1 && warnings.get(0).contains("{value} holds a value that cannot be saved (Broken)"),
                    kind + ": the class stands for the type: " + warnings);
            String shown;
            try {
                shown = Texts.stringify(broken);
            } catch (RuntimeException | Error e) {
                shown = e.toString();
            }
            check("Broken".equals(shown), kind + ": and for the text: " + shown);
        }
        RuntimeValue nameless = new RuntimeValue() {
            @Override public String display() { return null; }
            @Override public String typeName() { return null; }
        };
        check(Texts.stringify(nameless).startsWith("net.krz.skriptts.VariablesSaveTest$"),
                "a class without a name of its own has its full one: " + Texts.stringify(nameless));
    }

    private static void logsFailures(Path dir) throws Exception {
        List<String> warnings = new ArrayList<>();
        Logger logger = loggerTo(warnings);
        // The folder of the file is a file itself, so nothing can be written.
        Path blocked = Files.writeString(dir.resolve("blocked"), "");
        Path file = blocked.resolve("variables.json");
        List<Runnable> ticks = new ArrayList<>();
        Variables vars = new Variables(file, logger, ticks::add, Runnable::run);
        vars.set("a", 1.0);
        tick(ticks);
        check(warnings.size() == 1 && warnings.get(0).contains("could not save variables"), "a failed write is logged: " + warnings);
        vars.set("b", 1.0);
        tick(ticks);
        check(warnings.size() == 2, "every time");
        Files.delete(blocked);
        vars.set("c", 1.0);
        tick(ticks);
        check(read(file).equals("{\"a\":1,\"b\":1,\"c\":1}\n") && warnings.size() == 2, "the next write that works has it all");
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

        writesInBackground(dir);
        writesWhatHasChanged(dir);
        waitsForTheWriter(dir);
        doesNotHangOnAStuckWriter(dir);
        doesNotHangOnAStuckFinalWrite(dir);
        doesNotClaimSuccessWhenTheFurtherWriteFails(dir);
        secondSaveWaitsBrieflyAfterATimeout(dir);
        saveWaitsFullyAgainAfterASuccessfulWrite(dir);
        logsFailures(dir);
        savesBesideBrokenValues(dir);

        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all variables save checks passed");
    }
}
