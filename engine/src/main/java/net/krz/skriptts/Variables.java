package net.krz.skriptts;

import net.krz.skriptts.api.RuntimeValue;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.serializer.legacy.LegacyComponentSerializer;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Registry;
import org.bukkit.enchantments.Enchantment;
import org.bukkit.Material;
import org.bukkit.NamespacedKey;
import org.bukkit.OfflinePlayer;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.boss.BossBar;
import org.bukkit.boss.KeyedBossBar;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.inventory.meta.components.CustomModelDataComponent;

import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.AccessDeniedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFileAttributeView;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Consumer;
import java.util.logging.Logger;

/**
 * Persistent variable store: the engine's equivalent of a scripting
 * runtime's global variables. Keys are "name" or "name::index" (the
 * index already stringified by the engine). Values use the engine
 * value model: Double, Boolean, String, or Location.
 *
 * The store is written to variables.json in the plugin data folder.
 * A mutation does not write the file itself: it marks the store
 * dirty and asks the deferrer (the plugin passes "run on the next
 * server tick") for one write, so a trigger that sets thousands of
 * entries in a loop writes the file once instead of once per entry.
 * Writing the whole store per entry is quadratic: building a
 * 5000-entry list stalled the server thread for over 30 seconds
 * (Verify run 48217847519, the lists suite's /biglist), long enough
 * for connected clients to time out.
 *
 * The server thread only takes a snapshot; the writer (a thread of
 * the plugin) turns it into text and writes the file. The text of
 * plain values is kept, so only changed ones are turned into text
 * again; the file is still written as a whole. One write
 * runs at a time, and the changes made meanwhile share the next
 * one, which starts within a tick of the end of this one. A hard
 * crash thus loses what has changed since the last complete write
 * began: a tick or two for a small store, more for one that takes
 * longer to write. A normal shutdown calls save(), which waits a
 * bounded time for the writer and then writes the rest itself, on a
 * daemon thread and again with a bounded wait, so that a write stuck
 * on a file system that has stopped answering cannot hold the
 * shutdown: the stuck write is abandoned and superseded by the
 * write that follows it, whose newer generation it must not
 * displace when it resumes.
 * Without a deferrer (unit tests) every mutation saves immediately.
 *
 * Locations are encoded as tagged objects so they survive restarts.
 * Item stacks (phase 17) are encoded as tagged objects too —
 * material, amount, and the display name / lore in §-coded legacy
 * form, plus the item model and CustomModelData floats (RP-2),
 * the enchantments as a key-to-level map (phase 28), and the
 * hidden item tags (feedback D) as a raw-key-to-value map —
 * while inventories are runtime-only values and are never
 * written (like data sources).
 *
 * Every entry is encoded on its own. A value that cannot be
 * stored loses only itself: the rest of the store is written as
 * usual, and the log names the variable once. What is kept
 * follows the original (measured on Skript 2.17.1 across a
 * restart): players come back as a reference by UUID, worlds,
 * blocks, NaN and the infinities come back as they were, and
 * other entities and inventories do not come back.
 *
 * Nothing is lost because it could not be read. An entry whose
 * world is not loaded, or that is damaged, reads as not set and
 * goes back into the file as it was; a file that cannot be read
 * at all is set aside before anything is written. (The original
 * deletes such entries: measured on Skript 2.17.1.) A save
 * replaces the file in one step, so a server killed meanwhile
 * leaves the previous one.
 */
final class Variables {
    private static final String LOCATION_TAG = "__location";
    private static final String ITEM_TAG = "__item";
    private static final String TIMESPAN_TAG = "__timespan";
    private static final String DATE_TAG = "__date";
    private static final String KEYED_BOSS_BAR_TAG = "__keyedbossbar";
    private static final String PLAYER_TAG = "__player";
    private static final String WORLD_TAG = "__world";
    private static final String BLOCK_TAG = "__block";
    /** NaN and the infinities, which JSON numbers cannot express. */
    private static final String NUMBER_TAG = "__number";

    /** At most this many variables are named in warnings, so names built at run time cannot flood the log. */
    private static final int MAX_WARNED_VARIABLES = 256;

    private final VariableMap values = new VariableMap();
    /** Entries that could not be read, as parsed from the file; never a key of {@link #values}. */
    private final Map<String, Entry> unread = new LinkedHashMap<>();
    /** What the last save made of {@link #values}, in the same order: the next one takes over what is still the same. */
    private List<Entry> saved = List.of();
    /**
     * The last stored form of each location. A location does not
     * keep its world alive, so once that world is unloaded it may
     * no longer know the world's name.
     */
    private Map<Location, String> savedLocations = new IdentityHashMap<>();
    /**
     * The newest store of each file in this class loader. A plugin
     * disabled and enabled again leaves its daemon saver threads
     * behind; once a newer store for the same file exists they must
     * never write, however late the file system lets them resume.
     * (A reload that also reloads this class gets a fresh registry
     * and fresh locks; such a reload cannot be coordinated with.)
     */
    private static final AtomicLong storeSequence = new AtomicLong();
    private static final ConcurrentHashMap<Path, Long> newestStoreByFile = new ConcurrentHashMap<>();

    private final long storeGeneration = storeSequence.incrementAndGet();
    private final Path storeKey;
    /** Whether a store for this file existed before this one (a re-enable): its writes must not share a temporary file with the previous store's. */
    private final boolean previousStoreExisted;
    private final Path file;
    private final Logger logger;
    /** Runs a task on the server thread, later in this tick or in the next; null = save synchronously. */
    private final Consumer<Runnable> deferrer;
    /** Runs the writes of deferred saves. */
    private final Executor writer;
    /** True while a deferred save is pending; guarded by this. */
    private boolean saveScheduled;
    /** True while the writer has a save that is not finished; guarded by this. */
    private boolean writing;
    /** How long save() waits for a running write, and then for its own; tests shorten it. */
    long saveTimeoutMillis = 30_000L;
    /** The generation of the write that may replace the file; guarded by this. */
    private long activeGeneration;
    /** The newest generation started so far: only it may replace the file. */
    private volatile long nextGeneration;
    /** Generations up to this one were abandoned by save(): later writes use their own temporary file. */
    private volatile long abandonedGeneration;
    /** Replacements of one file, across store instances of this class loader, serialize on this. */
    private static final ConcurrentHashMap<Path, Object> replaceLocksByFile = new ConcurrentHashMap<>();

    /** Serializes replacing the file (or writing it directly), never writing a temporary file. */
    private final Object replaceLock;
    /** Whether failing to copy the file's permissions has already been warned about. */
    private final AtomicBoolean warnedPermissions = new AtomicBoolean();
    /**
     * The file holds variables that are not in memory, so it must
     * not be overwritten: it is being loaded, that failed part way
     * (the plugin is then disabled, which saves), or it could
     * neither be read nor kept elsewhere. Guarded by this.
     */
    private boolean saveBlocked;
    /** Variables already reported as not kept; guarded by this. */
    private final Set<String> warnedVariables = new HashSet<>();

    Variables(Path file, Logger logger) {
        this(file, logger, null);
    }

    Variables(Path file, Logger logger, Consumer<Runnable> deferrer) {
        this(file, logger, deferrer, Runnable::run);
    }

    Variables(Path file, Logger logger, Consumer<Runnable> deferrer, Executor writer) {
        storeKey = file.toAbsolutePath().normalize();
        previousStoreExisted = newestStoreByFile.put(storeKey, storeGeneration) != null;
        replaceLock = replaceLocksByFile.computeIfAbsent(storeKey, key -> new Object());
        this.file = file;
        this.logger = logger;
        this.deferrer = deferrer;
        this.writer = writer;
    }

    /** The value of a variable, a stored player as {@link #connected} has them. */
    synchronized Object get(String key) {
        return connected(values.get(key));
    }

    /**
     * What a value held by a variable, global or local, reads as: a
     * player is the connected player while they are online, also
     * after a reconnect or a restart. Everything else is returned
     * as it is (after a restart, an offline player).
     */
    static Object connected(Object value) {
        if (value instanceof OfflinePlayer stored) {
            Player online = Bukkit.getPlayer(stored.getUniqueId());
            if (online != null) return online;
        }
        return value;
    }

    /** Whether the file has an entry for a key that could not be read (and so is not set). */
    synchronized boolean isUnread(String key) {
        return unread.containsKey(key);
    }

    /** A memory-only key (memoryVar/memoryList: the name starts with "-"): kept in memory, never written. */
    private static boolean isMemoryKey(String key) {
        return key.startsWith("-");
    }

    synchronized void set(String key, Object value) {
        unread.remove(key);
        values.set(key, value);
        if (!isMemoryKey(key)) requestSave();
    }

    /** Numeric add: a missing or non-numeric current value counts as 0. Returns the new value. */
    synchronized double add(String key, double delta) {
        Object cur = values.get(key);
        double base = cur instanceof Number n ? n.doubleValue() : 0.0;
        double next = base + delta;
        unread.remove(key);
        values.set(key, next);
        if (!isMemoryKey(key)) requestSave();
        return next;
    }

    /** Put all entries and save once (used for database result cells). */
    synchronized void setAll(Map<String, Object> entries) {
        boolean persistent = false;
        for (Map.Entry<String, Object> e : entries.entrySet()) {
            unread.remove(e.getKey());
            values.set(e.getKey(), e.getValue());
            if (!isMemoryKey(e.getKey())) persistent = true;
        }
        if (persistent) requestSave();
    }

    /** Snapshot of the raw keys starting with the given prefix (used for list enumeration). */
    synchronized List<String> keysWithPrefix(String prefix) {
        return values.keysWithPrefix(prefix);
    }

    /** The smallest whole number from the given one that is no index of the list {base::*}, unread entries aside. */
    synchronized int firstFree(String base, int from) {
        return values.firstFree(base, from);
    }

    /** Remove every key starting with the given prefix and save once. */
    synchronized void removePrefix(String prefix) {
        values.removePrefix(prefix);
        unread.keySet().removeIf(k -> k.startsWith(prefix));
        if (!isMemoryKey(prefix)) requestSave();
    }

    synchronized void load() {
        // Loading is what a restarted plugin does with its new
        // store: from here this instance is the file's newest store.
        newestStoreByFile.put(storeKey, storeGeneration);
        values.clear();
        unread.clear();
        savedLocations.clear();
        saveBlocked = true;
        saveBlocked = !loadFile();
    }

    /** Returns whether saves may replace the file from now on. */
    private boolean loadFile() {
        if (!Files.exists(file)) return true;
        Map<?, ?> entries;
        boolean replaceable = true;
        boolean restored = false;
        try {
            entries = read(file);
        } catch (IOException | RuntimeException | StackOverflowError e) {
            replaceable = setAside(e);
            entries = restore(replaceable);
            restored = true;
            if (entries == null) return replaceable;
        }
        if (!restored) dropTemporary();
        for (Map.Entry<?, ?> e : entries.entrySet()) {
            String key = String.valueOf(e.getKey());
            Object raw = e.getValue();
            Object value;
            try {
                value = decode(raw);
            } catch (RuntimeException ex) {
                value = null;
            }
            if (value != null) {
                values.set(key, value);
                if (value instanceof Location loc) savedLocations.put(loc, Json.writeWithInfinities(raw));
            } else if (!(raw instanceof Map<?, ?> map && map.containsKey(KEYED_BOSS_BAR_TAG))) {
                // Bars are the exception: the server has loaded all
                // of its bars by now, so a missing one was deleted.
                unread.put(key, new Entry(key, raw));
            }
        }
        if (!unread.isEmpty()) {
            List<String> examples = unread.keySet().stream().limit(5).map(key -> "{" + key + "}").toList();
            logger.warning("skript-ts: " + unread.size() + " stored variable(s) could not be read, because"
                    + " the world is not loaded or the entry is damaged (for example: "
                    + String.join(", ", examples) + "). They read as not set and stay in "
                    + file.getFileName() + " unchanged until a script sets or deletes them.");
        }
        return replaceable;
    }

    private static Map<?, ?> read(Path path) throws IOException {
        if (Json.parse(Files.readString(path, StandardCharsets.UTF_8)) instanceof Map<?, ?> map) return map;
        throw new IOException("not a JSON object");
    }

    /** The file itself, behind a symbolic link if it is one: a save must not replace the link. */
    private Path target() throws IOException {
        return Files.exists(file) ? file.toRealPath() : file;
    }

    private static Path temporary(Path path) {
        return path.resolveSibling(path.getFileName() + ".tmp");
    }

    /**
     * The copy of the write save() makes of the latest variables
     * after abandoning a stuck one (and of any write started after
     * an abandonment): its own name by generation, so two writes
     * that run at the same time never share a temporary file.
     */
    private static Path temporaryFinal(Path path, long store, long generation) {
        return path.resolveSibling(path.getFileName() + ".tmp-final-" + store + "-" + generation);
    }

    private static String temporaryFinalPrefix(Path path) {
        return path.getFileName() + ".tmp-final-";
    }

    /** The generation-named copies next to the file, newest first; none if the folder cannot be listed. */
    private static List<Path> finalTemporaries(Path target) {
        Path parent = target.getParent();
        if (parent == null) return List.of();
        String prefix = temporaryFinalPrefix(target);
        List<Path> found = new ArrayList<>();
        try (var stream = Files.list(parent)) {
            stream.filter(p -> p.getFileName().toString().startsWith(prefix)).forEach(found::add);
        } catch (IOException | RuntimeException e) {
            return List.of();
        }
        found.sort((a, b) -> Long.compare(generationOf(b, prefix), generationOf(a, prefix)));
        return found;
    }

    private static long modified(Path path) {
        try {
            return Files.getLastModifiedTime(path).toMillis();
        } catch (IOException | RuntimeException e) {
            return -1;
        }
    }

    private static long generationOf(Path path, String prefix) {
        try {
            String suffix = path.getFileName().toString().substring(prefix.length());
            int dash = suffix.lastIndexOf('-');
            return Long.parseLong(dash >= 0 ? suffix.substring(dash + 1) : suffix);
        } catch (RuntimeException e) {
            return -1;
        }
    }

    /** A copy left next to a readable file is older or no better; it must not be restored later. */
    private void dropTemporary() {
        try {
            Path target = target();
            Files.deleteIfExists(temporary(target));
            for (Path copy : finalTemporaries(target)) deleteQuietly(copy);
        } catch (IOException e) {
            // The next save replaces the usual copy.
        }
    }

    private static void deleteQuietly(Path path) {
        try {
            Files.deleteIfExists(path);
        } catch (IOException | RuntimeException e) {
            // A later load or save deals with what is left.
        }
    }

    /**
     * The entries of the complete copy that a server killed while
     * it wrote the file directly has left (see replaceFile), or
     * null. The newest complete copy wins, by when it was written:
     * the copies of the writes save() made after abandoning a stuck
     * one and the usual one all compete by recency, so a copy left
     * by an earlier run never outranks a later run's usual copy. A
     * copy that does not parse was left half written and is passed
     * over. The copy stays until the file is whole again.
     */
    private Map<?, ?> restore(boolean replaceable) {
        Path target;
        try {
            target = target();
        } catch (IOException | RuntimeException e) {
            return null;
        }
        List<Path> candidates = new ArrayList<>(finalTemporaries(target));
        candidates.add(temporary(target));
        // Newest first; the sort is stable, so on a tie the
        // generation-named copies (already newest first) and then
        // the usual one keep their order.
        candidates.sort((a, b) -> Long.compare(modified(b), modified(a)));
        for (Path tmp : candidates) {
            Map<?, ?> entries;
            try {
                entries = read(tmp);
            } catch (IOException | RuntimeException | StackOverflowError e) {
                continue;
            }
            logger.warning("skript-ts: the variables were restored from the complete copy in " + tmp.getFileName() + ".");
            try {
                if (replaceable) {
                    Files.write(file, Files.readAllBytes(tmp));
                    // The file is whole again: the previous run's
                    // generation-named copies (this run has written
                    // none yet) must not outrank a later write's copy.
                    for (Path stale : finalTemporaries(target)) deleteQuietly(stale);
                }
            } catch (IOException e) {
                logger.warning("skript-ts: could not save variables to " + file + ": " + e.getMessage());
            }
            return entries;
        }
        return null;
    }

    /** Keep a file that cannot be read under another name before a save replaces it; false if that fails. */
    private boolean setAside(Throwable cause) {
        String name = file.getFileName() + ".unreadable";
        Path aside = file.resolveSibling(name);
        for (int i = 2; Files.exists(aside); i++) aside = file.resolveSibling(name + "-" + i);
        String problem = "skript-ts: could not load variables from " + file + ": " + cause;
        try {
            try {
                // A copy: a file mounted into a container cannot be moved.
                Files.copy(file, aside);
            } catch (IOException e) {
                // Without the right to read it, moving may still work.
                Files.move(file, aside);
            }
            logger.severe(problem + ". It was kept as " + aside.getFileName() + "; to use a repaired copy,"
                    + " stop the server and put it back as " + file.getFileName() + ".");
            return true;
        } catch (IOException e) {
            logger.severe(problem + ". It could not be kept under another name either (" + e + "), so"
                    + " variables are NOT saved until the server is restarted with a readable file.");
            return false;
        }
    }

    /**
     * One-time migration of player-name key segments to UUID
     * segments, run by the plugin after load while UUID keying is
     * in effect. Every index segment (the segments after the
     * variable name — a player only ever appears as an index,
     * never as the variable name itself) that exactly equals a
     * known player's name (the map's keys are lowercased names,
     * like all store segments; the plugin only maps names that
     * belong to exactly one UUID) is replaced by that player's
     * UUID. Nothing is deleted: an entry whose migrated key
     * already exists stays under its name key and is counted as a
     * conflict, and segments matching no known player stay as
     * they are — such data remains reachable by selecting the
     * legacy name-keying option.
     *
     * Safety warning (feedback B6-2): the store format records no
     * provenance for a key segment — a segment written from a
     * player value and one written from a plain text value that
     * happens to spell the player's name (for example a name
     * string produced by formatting the player) are the same
     * bytes, so the migration cannot limit itself to
     * player-derived keys: for a store written before provenance
     * could exist, "player-derived only" would mean migrating
     * nothing at all. The safeguard is therefore a warning, not
     * a filter: before anything moves, every candidate key is
     * counted and a warning naming example keys is logged, so an
     * operator who keys data by player-name strings can switch
     * to the legacy name-keying option instead. The migration
     * itself stays non-destructive either way.
     *
     * Returns {moved, conflicts, candidates}; saves once if
     * anything moved.
     */
    synchronized int[] migratePlayerNameKeys(Map<String, String> nameToUuid) {
        // First pass: the candidate keys — every entry with an
        // index segment that a known player's name would rewrite.
        List<String> candidates = new ArrayList<>();
        List<String> keys = values.keysWithPrefix("");
        keys.addAll(unread.keySet());
        for (String key : keys) {
            String[] segments = key.split("::", -1);
            for (int i = 1; i < segments.length; i++) {
                String uuid = nameToUuid.get(segments[i]);
                if (uuid != null && !uuid.equals(segments[i])) {
                    candidates.add(key);
                    break;
                }
            }
        }
        if (!candidates.isEmpty()) {
            int shown = Math.min(candidates.size(), 5);
            logger.warning("skript-ts: variable key migration (player name -> UUID): "
                    + candidates.size() + " stored "
                    + (candidates.size() == 1 ? "entry has" : "entries have")
                    + " an index segment equal to a known player name and will be migrated"
                    + " to UUID keys (for example: "
                    + String.join(", ", candidates.subList(0, shown)) + ")."
                    + " The store format cannot tell a player index apart from a plain text"
                    + " index, so a text key that merely spells a player's name (for example"
                    + " one written through the player's name as a string) migrates too and"
                    + " will no longer be reachable by that name string. Nothing is deleted;"
                    + " to keep name keys instead, stop the server and set"
                    + " variables.playerKeysUseUuid=false in config.json.");
        }
        int moved = 0;
        int conflicts = 0;
        for (String key : keys) {
            String[] segments = key.split("::", -1);
            boolean changed = false;
            for (int i = 1; i < segments.length; i++) {
                String uuid = nameToUuid.get(segments[i]);
                if (uuid != null && !uuid.equals(segments[i])) {
                    segments[i] = uuid;
                    changed = true;
                }
            }
            if (!changed) continue;
            String newKey = String.join("::", segments);
            if (values.containsKey(newKey) || unread.containsKey(newKey)) {
                conflicts++;
                continue;
            }
            if (unread.containsKey(key)) {
                unread.put(newKey, new Entry(newKey, unread.remove(key).value));
            } else {
                values.set(newKey, values.remove(key));
            }
            moved++;
        }
        if (moved > 0) requestSave();
        return new int[] {moved, conflicts, candidates.size()};
    }

    /**
     * Schedule one write of the whole store. Further mutations
     * before it runs ride on the same write.
     */
    private void requestSave() {
        if (deferrer == null) {
            save();
            return;
        }
        if (saveScheduled) return;
        saveScheduled = true;
        try {
            deferrer.accept(this::saveInBackground);
        } catch (RuntimeException e) {
            // The scheduler refuses tasks while the plugin is
            // disabling; write now rather than drop the change.
            save();
        }
    }

    /** The deferred save: only the snapshot is taken on this thread. */
    private synchronized void saveInBackground() {
        // save() was faster, or writeEnded() will ask again. (Asking
        // here for another look does not work: a task that a Bukkit
        // task schedules runs within the same tick, over and over.)
        if (!saveScheduled || writing) return;
        saveScheduled = false;
        if (saveBlocked) return;
        List<Entry> snapshot = snapshot();
        long generation = ++nextGeneration;
        activeGeneration = generation;
        writing = true;
        try {
            writer.execute(() -> {
                try {
                    write(snapshot, generation);
                } finally {
                    writeEnded(generation);
                }
            });
        } catch (RejectedExecutionException | Error e) {
            // Shut down, or no memory for another thread.
            writing = false;
            activeGeneration = 0;
            write(snapshot, generation);
        }
    }

    /**
     * A write has ended (on the writer thread, or on the thread
     * save() wrote the rest on): the changes made meanwhile are
     * next. A write that save() abandoned no longer owns the slot,
     * so ending it must not clear a newer write in its place.
     */
    private synchronized void writeEnded(long generation) {
        if (generation == activeGeneration) {
            writing = false;
            activeGeneration = 0;
        }
        notifyAll();
        if (writing || !saveScheduled || deferrer == null) return;
        try {
            deferrer.accept(this::saveInBackground);
        } catch (RuntimeException e) {
            // The plugin is disabling, which ends with save(). Not
            // here: only the server thread may take a snapshot.
            saveScheduled = false;
        }
    }

    /**
     * Write everything before returning, after a write that is
     * still running. Both waits are bounded by saveTimeoutMillis:
     * a write that does not finish in time (a file system that has
     * stopped answering, above all) is abandoned, and the write
     * made instead starts a newer generation, which the abandoned
     * one must not displace when it resumes. That write runs on
     * a daemon thread — itself waited
     * on with a bound — so even it cannot hold the shutdown, or
     * the JVM's exit, forever. The snapshot is still taken here,
     * on this (the server) thread.
     */
    synchronized void save() {
        boolean interrupted = false;
        long timeoutMillis = Math.max(0, saveTimeoutMillis);
        boolean abandoned = false;
        long deadline = System.nanoTime() + timeoutMillis * 1_000_000L;
        while (writing) {
            long remaining = deadline - System.nanoTime();
            if (remaining <= 0) {
                abandoned = true;
                break;
            }
            try {
                wait(Math.max(1, remaining / 1_000_000L));
            } catch (InterruptedException e) {
                interrupted = true;
            }
        }
        saveScheduled = false;
        boolean finalFinished = false;
        boolean finalAbandoned = false;
        AtomicBoolean finalSucceeded = new AtomicBoolean();
        if (!saveBlocked) {
            List<Entry> snapshot = snapshot();
            long generation = ++nextGeneration;
            if (abandoned) abandonedGeneration = activeGeneration;
            activeGeneration = generation;
            writing = true;
            Thread saver = new Thread(() -> {
                try {
                    if (write(snapshot, generation)) finalSucceeded.set(true);
                } finally {
                    writeEnded(generation);
                }
            }, "skript-ts variables save");
            saver.setDaemon(true);
            try {
                saver.start();
            } catch (Error e) {
                // No thread for the write: write here, as a writer
                // that refuses a task leaves it to the caller.
                if (write(snapshot, generation)) finalSucceeded.set(true);
                writeEnded(generation);
            }
            long finalDeadline = System.nanoTime() + timeoutMillis * 1_000_000L;
            while (writing && activeGeneration == generation) {
                long remaining = finalDeadline - System.nanoTime();
                if (remaining <= 0) break;
                try {
                    wait(Math.max(1, remaining / 1_000_000L));
                } catch (InterruptedException e) {
                    interrupted = true;
                }
            }
            if (!writing && activeGeneration == 0) {
                finalFinished = true;
            } else if (activeGeneration == generation) {
                // Still this write, still running: stop waiting for
                // it. It stays the newest write, so if it finishes
                // after all it writes the latest snapshot then; a
                // newer write starting later supersedes it.
                // (Another save() may already have taken its place;
                // then that save() owns the file and the report.)
                abandonedGeneration = generation;
                writing = false;
                activeGeneration = 0;
                finalAbandoned = true;
                notifyAll();
            }
        }
        if (abandoned || finalAbandoned) {
            logger.warning(timeoutWarning(timeoutMillis, abandoned, finalFinished && finalSucceeded.get(), finalAbandoned));
        }
        if (interrupted) Thread.currentThread().interrupt();
    }

    /** What a bounded wait in save() gave up on. Variable values are never named here. */
    private String timeoutWarning(long timeoutMillis, boolean abandoned, boolean succeeded, boolean finalAbandoned) {
        StringBuilder message = new StringBuilder("skript-ts: saving variables to " + file
                + " did not finish within " + timeoutMillis + " ms");
        if (abandoned) {
            message.append(": the write that was already running was abandoned and superseded by a further write");
        }
        if (finalAbandoned) {
            message.append(abandoned ? "; the further write of the latest variables also did not finish"
                    : ": the write of the latest variables did not finish")
                    .append(", so changes since the last completed save may be lost");
        } else if (saveBlocked) {
            message.append("; no further write was attempted because saving to this file is blocked,"
                    + " so changes since the last completed save may be lost");
        } else if (succeeded) {
            message.append("; a further write of the latest variables has saved them");
        } else if (abandoned) {
            message.append("; a further write of the latest variables did not succeed either,"
                    + " so changes since the last completed save may be lost");
        }
        return message.append('.').toString();
    }

    /** A variable as it is when a save starts. */
    private static final class Entry {
        /** The text of a variable that is not kept. It has an entry so that both orders stay the same. */
        static final byte[] NOT_KEPT = {};

        final String key;
        /** What the writer encodes: a value that never changes, or {@link Encoded}. */
        Object value;
        /** The entry as it stands in the file, once the writer has encoded it. */
        byte[] text;

        Entry(String key, Object value) {
            this.key = key;
            this.value = value;
        }
    }

    /** The stored form of a value that may change while the writer runs, or must only be asked on the server thread. */
    private record Encoded(String json) {
    }

    /**
     * The entries to write. Those whose value never changes are the
     * same objects as in the last save while the variable holds the
     * same value, so the writer encodes only what has changed. Keys
     * keep their order and new ones come last, in the store and in
     * the last save alike: one pass over both finds them.
     */
    private List<Entry> snapshot() {
        List<Entry> out = new ArrayList<>(values.size());
        Map<Location, String> locations = new IdentityHashMap<>();
        Iterator<Entry> last = saved.iterator();
        for (Map.Entry<String, Object> e : values.entries()) {
            String key = e.getKey();
            // Memory-only variables (names starting with "-") are
            // never written, mirroring the original (probed on
            // Skript 2.17.1): they live for the session only. The
            // mutation paths skip requestSave() for them too, so
            // this also covers a file hand-edited to contain one.
            if (isMemoryKey(key)) continue;
            Entry before = null;
            while (last.hasNext() && (before = last.next()).key != key) before = null;
            Object value = e.getValue();
            if (value instanceof Double || value instanceof String || value instanceof Boolean) {
                out.add(before != null && before.value == value ? before : new Entry(key, value));
                continue;
            }
            String json = encodeNow(key, value);
            Entry entry = new Entry(key, new Encoded(json));
            if (json == null) entry.text = Entry.NOT_KEPT;
            else if (value instanceof Location loc) locations.put(loc, json);
            out.add(entry);
        }
        savedLocations = locations;
        saved = out;
        if (unread.isEmpty()) return out;
        List<Entry> all = new ArrayList<>(out);
        for (Entry entry : unread.values()) {
            if (!isMemoryKey(entry.key)) all.add(entry);
        }
        return all;
    }

    /** The stored form of a value, or null, with a warning, if it is not kept. */
    private String encodeNow(String key, Object value) {
        try {
            Object encoded = encode(value);
            if (encoded != null) return Json.writeWithInfinities(encoded);
            warnNotKept(key, describe(value));
            return null;
        } catch (RuntimeException | StackOverflowError ex) {
            String json = value instanceof Location loc ? savedLocations.get(loc) : null;
            if (json == null) warnNotKept(key, describe(value) + ": " + ex.getMessage());
            return json;
        }
    }

    /**
     * Write a snapshot to the file; on the writer thread, or on the
     * daemon thread save() writes the rest on when the server stops.
     * A generation a newer write has superseded writes nothing in
     * the end: replaceFile checks again right before replacing.
     * Returns whether the file was written.
     */
    private boolean write(List<Entry> snapshot, long generation) {
        try {
            List<byte[]> content = new ArrayList<>(snapshot.size());
            for (Entry entry : snapshot) {
                byte[] text = entry.text;
                if (text == Entry.NOT_KEPT) continue;
                if (text == null) {
                    String json = entry.value instanceof Encoded now ? now.json : Json.writeWithInfinities(encode(entry.value));
                    text = (Json.write(entry.key) + ':' + json).getBytes(StandardCharsets.UTF_8);
                    // The next save encodes the others again.
                    if (entry.value instanceof Encoded) entry.value = null;
                    else entry.text = text;
                }
                content.add(text);
            }
            if (isSuperseded(generation)) return false;
            Files.createDirectories(file.getParent());
            return replaceFile(content, generation);
        } catch (IOException | RuntimeException | Error e) {
            // Whatever it is, the variables are still in memory.
            logger.warning("skript-ts: could not save variables to " + file + ": " + e
                    + ". The next save tries again.");
            return false;
        }
    }

    private static void writeEntries(Path path, List<byte[]> content) throws IOException {
        try (OutputStream out = new BufferedOutputStream(Files.newOutputStream(path), 1 << 16)) {
            out.write('{');
            boolean first = true;
            for (byte[] entry : content) {
                if (!first) out.write(',');
                first = false;
                out.write(entry);
            }
            out.write('}');
            out.write('\n');
        }
    }

    /**
     * Whether this write may no longer replace the file: a newer
     * write has started since, or a newer store instance has taken
     * over (the plugin was disabled and enabled again). The newest write itself may finish
     * and replace the file whenever it gets there, even after
     * save() gave up waiting for it — its content is the latest
     * snapshot there is until another write starts.
     */
    private boolean isSuperseded(long generation) {
        return generation != nextGeneration || supersededByNewerStore();
    }

    /** Whether a newer store instance has taken over this file (see {@link #newestStoreByFile}). */
    private boolean supersededByNewerStore() {
        Long newest = newestStoreByFile.get(storeKey);
        return newest == null || newest.longValue() != storeGeneration;
    }

    /**
     * Write next to the file, then put the result in its place. A
     * process killed at any point leaves the old file or the new
     * one, never a part. It is not forced to the disk: that would
     * make each write longer, and only a crash of the whole machine
     * could tell the difference. Returns whether the file was
     * replaced (or written directly).
     */
    private boolean replaceFile(List<byte[]> content, long generation) throws IOException {
        if (isSuperseded(generation)) return false;
        Path target = target();
        // After an abandonment, writes use a copy of their own
        // generation's name: a stuck write that resumes must never
        // write into (or move) the temporary file of the write that
        // replaced it. Until then save()'s write, like every write,
        // uses the usual copy: it starts only once no other write is
        // running, or after abandoning the one that was.
        Path tmp = abandonedGeneration > 0 || previousStoreExisted
                ? temporaryFinal(target, storeGeneration, generation)
                : temporary(target);
        try {
            Files.deleteIfExists(tmp);
            Files.createFile(tmp);
        } catch (AccessDeniedException e) {
            // The folder is read-only, the file may not be. (On any
            // other failure, a full disk above all, the old content
            // is worth more than an attempt.)
            return writeDirectly(target, content, generation);
        }
        copyPosixPermissions(tmp, target);
        try {
            writeEntries(tmp, content);
        } catch (IOException e) {
            // Ours alone (its own name after an abandonment or a
            // re-enable): do not leave one behind per failed write.
            deleteQuietly(tmp);
            throw e;
        }
        boolean superseded = false;
        try {
            // The check and the replacement are one step under the
            // lock, so an abandoned write that resumes late cannot
            // slip its older content in after a newer write.
            synchronized (replaceLock) {
                superseded = isSuperseded(generation);
                if (!superseded) {
                    Files.move(tmp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
                }
            }
        } catch (IOException e) {
            // Some files cannot be replaced, only written to (a
            // file mounted into a container). The complete copy stays
            // until that is done; load() goes back to it.
            boolean direct = writeDirectly(target, content, generation);
            if (direct || !supersededByNewerStore()) deleteQuietly(tmp);
            return direct;
        }
        if (superseded && !supersededByNewerStore()) deleteQuietly(tmp);
        return !superseded;
    }

    /**
     * Write the file itself, for a file that cannot be replaced (or
     * a folder that cannot hold the copy). The superseded check is
     * repeated under the lock that serializes replacements, so an
     * abandoned write writes the file neither over nor interleaved
     * with a newer one: whichever write writes it, writes it whole.
     */
    private boolean writeDirectly(Path target, List<byte[]> content, long generation) throws IOException {
        synchronized (replaceLock) {
            if (isSuperseded(generation)) return false;
            writeEntries(target, content);
            return true;
        }
    }

    /**
     * Give the copy the permissions of the file it replaces, asked
     * through that file's own attribute view. The file store is
     * deliberately not asked: on some systems (macOS) answering it
     * lists every mount, so one unresponsive unrelated drive would
     * stall every save. Where there is no POSIX view (Windows), or
     * reading or applying the permissions fails, the copy — and
     * the save — goes ahead without them; that is warned about
     * once, not per save. Nothing outside copying the permissions
     * is caught here.
     */
    private void copyPosixPermissions(Path tmp, Path target) {
        try {
            if (!Files.exists(target)) return;
            PosixFileAttributeView view = Files.getFileAttributeView(target, PosixFileAttributeView.class);
            if (view == null) return;
            Files.setPosixFilePermissions(tmp, view.readAttributes().permissions());
        } catch (IOException | RuntimeException e) {
            // UnsupportedOperationException included.
            if (warnedPermissions.compareAndSet(false, true)) {
                logger.warning("skript-ts: could not copy the permissions of " + file
                        + " onto the new variables file (" + e + "); saving without them.");
            }
        }
    }

    /** Warn once per variable; the elements of a list share one warning. */
    private void warnNotKept(String key, String reason) {
        int index = key.indexOf("::");
        String name = index < 0 ? key : key.substring(0, index) + "::*";
        if (warnedVariables.size() >= MAX_WARNED_VARIABLES || !warnedVariables.add(name)) return;
        logger.warning("skript-ts: {" + name + "} holds a value that cannot be saved (" + reason
                + "); it will be lost when the server stops. Other variables are saved as usual.");
    }

    /** The kind of a value for a warning; never its content (a data source carries credentials). */
    private static String describe(Object value) {
        if (value instanceof Entity) return "entity";
        if (value instanceof Inventory) return "inventory";
        if (value instanceof BossBar) return "boss bar";
        if (value instanceof RuntimeValue runtime) return Texts.said(runtime, RuntimeValue::typeName);
        if (value instanceof Paint.Shape) return "shape";
        if (value instanceof Paint.Fill) return "fill";
        return value.getClass().getSimpleName();
    }

    /** The stored form of a value; null means it is not kept across a restart. */
    private static Object encode(Object value) {
        if (value instanceof Paint.Shape || value instanceof Paint.Fill) {
            // Runtime-only values (world paint family): geometry
            // and material distributions are code, not data; they
            // are dropped on save like a data source.
            return null;
        }
        if (value instanceof RuntimeValue) {
            // Never written to variables.json, so credentials inside
            // a data source URL stay out of the file.
            return null;
        }
        if (value instanceof Inventory) {
            // Runtime-only value (phase 17): an inventory is a live
            // view/container, not data; it is dropped on save like
            // a data source.
            return null;
        }
        if (value instanceof OfflinePlayer player) {
            // Online or not, only who it is: the original stores
            // an online player as an offline player too.
            Map<String, Object> m = new LinkedHashMap<>();
            m.put(PLAYER_TAG, Boolean.TRUE);
            m.put("uuid", player.getUniqueId().toString());
            return m;
        }
        if (value instanceof Entity) {
            // Not kept, as in the original, even if the entity
            // itself is still in the world after the restart.
            return null;
        }
        if (value instanceof World world) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put(WORLD_TAG, Boolean.TRUE);
            m.put("name", world.getName());
            return m;
        }
        if (value instanceof Block block) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put(BLOCK_TAG, Boolean.TRUE);
            m.put("world", block.getWorld().getName());
            m.put("x", (double) block.getX());
            m.put("y", (double) block.getY());
            m.put("z", (double) block.getZ());
            return m;
        }
        if (value instanceof Number number && !Double.isFinite(number.doubleValue())) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put(NUMBER_TAG, Double.toString(number.doubleValue()));
            return m;
        }
        if (value instanceof KeyedBossBar keyed) {
            // Keyed boss bars persist by key (phase 24): the bar
            // itself lives in the server's persistent boss bar
            // storage, so the variable only records its key. On
            // decode the bar is looked up again; a bar deleted
            // since decodes to no value.
            Map<String, Object> m = new LinkedHashMap<>();
            m.put(KEYED_BOSS_BAR_TAG, Boolean.TRUE);
            m.put("key", keyed.getKey().toString());
            return m;
        }
        if (value instanceof BossBar) {
            // Runtime-only value (phase 21): a boss bar is a live
            // server-registered display, not data; it is dropped
            // on save like an inventory.
            return null;
        }
        if (value instanceof ItemStack stack) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put(ITEM_TAG, Boolean.TRUE);
            m.put("material", stack.getType().name());
            m.put("amount", (double) stack.getAmount());
            ItemMeta meta = stack.getItemMeta();
            if (meta != null && meta.hasDisplayName()) {
                Component name = meta.displayName();
                if (name != null) {
                    m.put("name", LegacyComponentSerializer.legacySection().serialize(name));
                }
            }
            if (meta != null && meta.hasLore()) {
                List<Component> lore = meta.lore();
                if (lore != null && !lore.isEmpty()) {
                    List<Object> lines = new ArrayList<>();
                    for (Component line : lore) {
                        lines.add(LegacyComponentSerializer.legacySection().serialize(line));
                    }
                    m.put("lore", lines);
                }
            }
            // The RP-2 components persist too, so a stored custom
            // item keeps its model across restarts.
            if (meta != null && meta.hasItemModel()) {
                NamespacedKey itemModel = meta.getItemModel();
                if (itemModel != null) {
                    m.put("itemModel", itemModel.toString());
                }
            }
            if (meta != null) {
                CustomModelDataComponent cmdComponent = meta.getCustomModelDataComponent();
                if (cmdComponent != null) {
                    List<Float> floats = cmdComponent.getFloats();
                    if (floats != null && !floats.isEmpty()) {
                        List<Object> cmdFloats = new ArrayList<>(floats.size());
                        for (Float f : floats) {
                            cmdFloats.add(f.doubleValue());
                        }
                        m.put("cmdFloats", cmdFloats);
                    }
                }
            }
            // Enchantments (phase 28): registry key -> level.
            // Files written before this field existed simply
            // have no "ench" entry and decode as unenchanted.
            if (meta != null && meta.hasEnchants()) {
                Map<String, Object> ench = new LinkedHashMap<>();
                for (Map.Entry<Enchantment, Integer> entry : meta.getEnchants().entrySet()) {
                    ench.put(entry.getKey().getKey().getKey(), (double) entry.getValue());
                }
                m.put("ench", ench);
            }
            // Hidden item tags (feedback D): this plugin's PDC
            // entries as raw key -> value (text stays text,
            // numbers stay numbers, booleans stay booleans — the
            // PDC type is re-derived from the value on decode).
            // The field is omitted entirely for an untagged
            // stack, so entries written by older versions (which
            // simply have no "tags" field) and entries for
            // untagged stacks keep exactly their old shape.
            Map<String, Object> tags = ItemTags.encode(stack);
            if (!tags.isEmpty()) {
                m.put("tags", tags);
            }
            return m;
        }
        if (value instanceof Location loc) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put(LOCATION_TAG, Boolean.TRUE);
            m.put("world", loc.getWorld() == null ? "" : loc.getWorld().getName());
            m.put("x", loc.getX());
            m.put("y", loc.getY());
            m.put("z", loc.getZ());
            m.put("yaw", (double) loc.getYaw());
            m.put("pitch", (double) loc.getPitch());
            return m;
        }
        // Timespans are plain data and persist like numbers —
        // the original stores them in its variable store too.
        // The millisecond count is exact in a double up to 2^53.
        if (value instanceof Timespan timespan) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put(TIMESPAN_TAG, Boolean.TRUE);
            m.put("ms", (double) timespan.ms);
            m.put("eternal", timespan.eternal);
            return m;
        }
        // Dates are plain data too (feedback C3): the epoch
        // millisecond count, exact in a double up to 2^53.
        if (value instanceof SkriptDate date) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put(DATE_TAG, Boolean.TRUE);
            m.put("ms", (double) date.epochMs);
            return m;
        }
        return value;
    }

    private static Object decode(Object value) {
        if (value instanceof Map<?, ?> map && Boolean.TRUE.equals(map.get(ITEM_TAG))) {
            Material material = Material.matchMaterial(String.valueOf(map.get("material")));
            if (material == null) return null;
            ItemStack stack = new ItemStack(material, (int) num(map.get("amount")));
            ItemMeta meta = stack.getItemMeta();
            if (meta != null) {
                boolean touched = false;
                if (map.get("name") instanceof String name) {
                    meta.displayName(LegacyComponentSerializer.legacySection().deserialize(name));
                    touched = true;
                }
                if (map.get("lore") instanceof List<?> lore) {
                    List<Component> lines = new ArrayList<>();
                    for (Object line : lore) {
                        lines.add(LegacyComponentSerializer.legacySection()
                                .deserialize(String.valueOf(line)));
                    }
                    meta.lore(lines);
                    touched = true;
                }
                if (map.get("itemModel") instanceof String itemModel) {
                    NamespacedKey itemModelKey = NamespacedKey.fromString(itemModel);
                    if (itemModelKey != null) {
                        meta.setItemModel(itemModelKey);
                        touched = true;
                    }
                }
                if (map.get("cmdFloats") instanceof List<?> rawCmdFloats) {
                    List<Float> cmdFloats = new ArrayList<>(rawCmdFloats.size());
                    for (Object rawCmdFloat : rawCmdFloats) {
                        if (rawCmdFloat instanceof Number number) {
                            cmdFloats.add(number.floatValue());
                        }
                    }
                    CustomModelDataComponent cmdComponent = meta.getCustomModelDataComponent();
                    if (cmdComponent != null && !cmdFloats.isEmpty()) {
                        cmdComponent.setFloats(cmdFloats);
                        meta.setCustomModelDataComponent(cmdComponent);
                        touched = true;
                    }
                }
                // Enchantments (phase 28): applied ignoring
                // restrictions, as the original stores over-cap
                // and incompatible enchantments too. A missing
                // field (pre-phase-28 files) means unenchanted.
                if (map.get("ench") instanceof Map<?, ?> enchMap) {
                    for (Map.Entry<?, ?> entry : enchMap.entrySet()) {
                        Enchantment resolved = Registry.ENCHANTMENT.get(
                                NamespacedKey.minecraft(String.valueOf(entry.getKey())));
                        if (resolved != null && entry.getValue() instanceof Number level) {
                            meta.addEnchant(resolved, level.intValue(), true);
                            touched = true;
                        }
                    }
                }
                // Hidden item tags (feedback D): re-applied under
                // the plugin's NamespacedKey with the PDC type
                // re-derived from each value. A missing field
                // (saves written before tags existed) means the
                // stack is untagged — old saves decode unchanged.
                if (map.get("tags") instanceof Map<?, ?> tagsMap) {
                    if (ItemTags.apply(meta, tagsMap)) touched = true;
                }
                if (touched) stack.setItemMeta(meta);
            }
            return stack;
        }
        if (value instanceof Map<?, ?> map && Boolean.TRUE.equals(map.get(LOCATION_TAG))) {
            String worldName = String.valueOf(map.get("world"));
            // "" is a worldless location (written that way on
            // purpose): it comes back worldless instead of
            // vanishing (issue #283). A named world that is not
            // loaded stays unset, as before.
            World world = worldName.isEmpty() ? null : Bukkit.getWorld(worldName);
            if (!worldName.isEmpty() && world == null) return null;
            return new Location(
                    world,
                    num(map.get("x")), num(map.get("y")), num(map.get("z")),
                    (float) num(map.get("yaw")), (float) num(map.get("pitch")));
        }
        if (value instanceof Map<?, ?> map && Boolean.TRUE.equals(map.get(TIMESPAN_TAG))) {
            if (Boolean.TRUE.equals(map.get("eternal"))) {
                return Timespan.ETERNAL;
            }
            return Timespan.ofMs((long) num(map.get("ms")));
        }
        if (value instanceof Map<?, ?> map && Boolean.TRUE.equals(map.get(DATE_TAG))) {
            return SkriptDate.ofEpochMs((long) num(map.get("ms")));
        }
        if (value instanceof Map<?, ?> map && Boolean.TRUE.equals(map.get(KEYED_BOSS_BAR_TAG))) {
            NamespacedKey nk = NamespacedKey.fromString(String.valueOf(map.get("key")));
            return nk == null ? null : Bukkit.getBossBar(nk);
        }
        if (value instanceof Map<?, ?> map && Boolean.TRUE.equals(map.get(PLAYER_TAG))) {
            return Bukkit.getOfflinePlayer(UUID.fromString(String.valueOf(map.get("uuid"))));
        }
        if (value instanceof Map<?, ?> map && Boolean.TRUE.equals(map.get(WORLD_TAG))) {
            return Bukkit.getWorld(String.valueOf(map.get("name")));
        }
        if (value instanceof Map<?, ?> map && Boolean.TRUE.equals(map.get(BLOCK_TAG))) {
            World world = Bukkit.getWorld(String.valueOf(map.get("world")));
            return world == null ? null
                    : world.getBlockAt((int) num(map.get("x")), (int) num(map.get("y")), (int) num(map.get("z")));
        }
        if (value instanceof Map<?, ?> map && map.get(NUMBER_TAG) instanceof String number) {
            return Double.valueOf(number);
        }
        return value;
    }

    private static double num(Object v) {
        return v instanceof Number n ? n.doubleValue() : 0.0;
    }
}
