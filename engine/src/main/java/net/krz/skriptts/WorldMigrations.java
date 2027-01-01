package net.krz.skriptts;

import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.function.BiConsumer;
import java.util.logging.Level;
import java.util.regex.Pattern;
import org.bukkit.Bukkit;
import org.bukkit.Chunk;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.block.data.BlockData;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.scheduler.BukkitTask;

/**
 * Applies world migrations for the CLI's {@code skript-ts world}.
 *
 * <p>The CLI talks through files, like the reload.request /
 * reload.status pair: it puts {@code <id>.request.json} (and the
 * migration as {@code <id>.stsworld}) into {@code plugins/skript-ts/world/},
 * and reads progress and the outcome from {@code <id>.status.json}.
 * Nothing is said in chat.
 *
 * <p>The applied Ver. lives in the world's own folder
 * ({@value #STATE_FILE}), so a restored backup brings its Ver. along.
 * Order is what makes an interruption safe: the state file first says
 * which migration is under way, then blocks are written, then the world
 * is flushed to disk, and only then does the Ver. change. Writing a
 * cell twice is harmless, so after a crash the same migration simply
 * runs again, in either direction.
 */
final class WorldMigrations {

    static final String STATE_FILE = "skript-ts-world.json";
    private static final Pattern REQUEST = Pattern.compile("([A-Za-z0-9-]{1,64})\\.request\\.json");
    /** Chunks held loaded at a time, including the ones still loading. */
    private static final int CHUNK_WINDOW = 48;
    /** Chunks held on top of those, written, until their light is worked out. */
    private static final int SETTLING_WINDOW = 144;
    private static final int DEFAULT_BUDGET_MS = 25;
    private static final int STATUS_INTERVAL_TICKS = 5;
    /** Chunks looked at, spread over the drawing, to tell whether it is built already. */
    private static final int SURVEY_CHUNKS = 64;
    /** Percentage of the surveyed blocks in place from which a drawing counts as built. */
    private static final int BUILT_PERCENT = 25;

    private final JavaPlugin plugin;
    private final ChunkHolds chunkHolds;
    private final Path dir;
    private final BukkitTask pollTask;
    /** Requests already answered whose file could not be deleted. */
    private final Set<String> undeletable = new HashSet<>();
    /** The one migration under way; null when idle. */
    private Job job;

    WorldMigrations(JavaPlugin plugin, ChunkHolds chunkHolds) {
        this.plugin = plugin;
        this.chunkHolds = chunkHolds;
        this.dir = plugin.getDataFolder().toPath().resolve("world");
        // Whatever is here was meant for an earlier run of the server.
        // Its CLI sees the status file disappear and says so.
        File[] stale = dir.toFile().listFiles(File::isFile);
        if (stale != null) for (File f : stale) f.delete();
        pollTask = Bukkit.getScheduler().runTaskTimer(plugin, this::poll, 10L, 10L);
    }

    void shutdown() {
        pollTask.cancel();
        if (job != null) job.fail("stopped", "the server stopped");
    }

    /** One look for requests; runs on the main thread. */
    private void poll() {
        String[] names = dir.toFile().list();
        if (names == null) return;
        for (String name : names) {
            var m = REQUEST.matcher(name);
            if (m.matches() && !undeletable.contains(m.group(1))) handle(m.group(1));
        }
    }

    /** Takes a request out of the folder, whatever is in it, so that it is answered only once. */
    private String take(String id) throws IOException {
        Path path = dir.resolve(id + ".request.json");
        try {
            return Files.readString(path, StandardCharsets.UTF_8);
        } finally {
            try {
                Files.deleteIfExists(path);
            } catch (IOException e) {
                undeletable.add(id);
                plugin.getLogger().warning("skript-ts: cannot delete " + path + ", ignoring it from now on: " + e);
            }
        }
    }

    private void handle(String id) {
        try {
            Map<?, ?> request = (Map<?, ?>) Json.parse(take(id));
            World world = Bukkit.getWorld(String.valueOf(request.get("world")));
            if (world == null) {
                throw new Refused("world", "the server has no world \"" + request.get("world") + "\"");
            }
            String action = String.valueOf(request.get("action"));
            if (action.equals("status")) {
                writeStatus(id, "done", world, Map.of());
                return;
            }
            if (job != null) {
                throw new Refused("busy", "another migration is under way (" + job.describe() + ")");
            }
            switch (action) {
                case "baseline" -> baseline(id, world, request);
                case "apply" -> {
                    job = new Job(id, world, request);
                    job.start();
                }
                default -> throw new Refused("request", "unknown request: " + action);
            }
        } catch (Refused e) {
            writeFailure(id, null, e.code, e.getMessage());
        } catch (Throwable e) {
            writeFailure(id, null, "request", "cannot handle the request: " + e);
        }
    }

    /** Record a Ver. without writing blocks, for a world that already looks like it. */
    private void baseline(String id, World world, Map<?, ?> request) throws IOException, Refused {
        State state = State.read(world);
        if (state.version != 0 || state.pendingVersion != 0) {
            throw new Refused("version", "the world already has a recorded Ver. (" + state.describe() + ")");
        }
        new State(((Number) request.get("version")).intValue(), (String) request.get("hash"), 0, "").write(world);
        writeStatus(id, "done", world, Map.of());
    }

    // ------------------------------------------------------------------
    // The Ver. a world is at
    // ------------------------------------------------------------------

    /**
     * @param version the applied Ver., 0 for none
     * @param hash the hash of that Ver.'s file, "" for none
     * @param pendingVersion the migration that was started and has not finished, 0 for none
     */
    private record State(int version, String hash, int pendingVersion, String pendingHash) {

        static State read(World world) throws IOException, Refused {
            Path path = path(world);
            if (!Files.exists(path)) return new State(0, "", 0, "");
            try {
                Map<?, ?> map = (Map<?, ?>) Json.parse(Files.readString(path, StandardCharsets.UTF_8));
                int pendingVersion = 0;
                String pendingHash = "";
                if (map.get("pending") instanceof Map<?, ?> pending) {
                    pendingVersion = ((Number) pending.get("version")).intValue();
                    pendingHash = (String) pending.get("hash");
                }
                return new State(((Number) map.get("version")).intValue(), (String) map.get("hash"),
                        pendingVersion, pendingHash);
            } catch (RuntimeException e) {
                throw new Refused("state", "cannot read the world's Ver. record: " + path + " (" + e.getMessage() + ")");
            }
        }

        private static Path path(World world) throws IOException {
            Path path = world.getWorldFolder().toPath().resolve(STATE_FILE);
            // Updating a server to a Paper that keeps each dimension in a
            // folder of its own moves the blocks there, but not our file.
            Path before = Bukkit.getWorldContainer().toPath().resolve(world.getName()).resolve(STATE_FILE);
            if (!Files.exists(path) && Files.exists(before)) Files.move(before, path);
            return path;
        }

        Map<String, Object> toMap() {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("version", version);
            map.put("hash", hash);
            if (pendingVersion != 0) {
                map.put("pending", Map.of("version", pendingVersion, "hash", pendingHash));
            }
            return map;
        }

        void write(World world) throws IOException {
            Path path = path(world);
            Path tmp = path.resolveSibling(STATE_FILE + ".tmp");
            try (FileChannel out = FileChannel.open(tmp, StandardOpenOption.CREATE,
                    StandardOpenOption.WRITE, StandardOpenOption.TRUNCATE_EXISTING)) {
                ByteBuffer bytes = ByteBuffer.wrap(Json.write(toMap()).getBytes(StandardCharsets.UTF_8));
                while (bytes.hasRemaining()) out.write(bytes);
                out.force(true);
            }
            replace(tmp, path);
        }

        String describe() {
            return "Ver." + version + (pendingVersion == 0 ? "" : ", with Ver." + pendingVersion + " unfinished");
        }
    }

    // ------------------------------------------------------------------
    // Applying one migration
    // ------------------------------------------------------------------

    private interface Step {
        void run() throws Exception;
    }

    private final class Job {
        private final String id;
        private final World world;
        private final boolean up;
        private final boolean fromScratch;
        private final long budgetNanos;
        private final long startedAt = System.nanoTime();

        private WorldPatch patch;
        private State from;
        private State target;
        /** The chunks to go through: a sample while surveying, then all of them. */
        private List<WorldPatch.ChunkPart> chunks;
        /** While surveying, the runs that tell a built drawing from bare terrain; else null. */
        private boolean[] telling;
        private long surveyed;
        private long inPlace;
        /** Block to write per run id; index 0 (leave alone) stays null. */
        private BlockData[] blocks;
        /** By pair: the block that has to be there for the pair to be written; null for any. */
        private BlockData[] required;
        private int nextChunk;
        private int held;
        private final ArrayDeque<Loaded> ready = new ArrayDeque<>();
        /** By chunk key: how many chunks of the drawing at hand need it loaded, next to them or as one. */
        private final Map<Long, Integer> needed = new HashMap<>();
        /** By chunk key: the chunks that this job holds. */
        private final Set<Long> holding = new HashSet<>();
        /** Written chunks whose light is still being worked out. */
        private final List<Loaded> settling = new ArrayList<>();
        /** Chunks whose light was not seen to be worked out. */
        private int unsettled;
        private long visited;
        private long written;
        private int ticks;
        private BukkitTask task;
        private boolean ended;

        /** A loaded chunk with the read position of its next section. */
        private static final class Loaded {
            final Chunk chunk;
            final WorldPatch.Reader in;
            int sections;
            /** One of the blocks written; air, if there was any. */
            Block written;
            boolean air;
            /** Tells when the light is worked out. */
            LightMark mark;

            Loaded(Chunk chunk, WorldPatch.Reader in, int sections) {
                this.chunk = chunk;
                this.in = in;
                this.sections = sections;
            }
        }

        Job(String id, World world, Map<?, ?> request) {
            this.id = id;
            this.world = world;
            this.up = !"down".equals(request.get("direction"));
            this.fromScratch = Boolean.TRUE.equals(request.get("fromScratch"));
            int budget = request.get("budgetMs") instanceof Number n ? n.intValue() : DEFAULT_BUDGET_MS;
            this.budgetNanos = Math.max(1, Math.min(1000, budget)) * 1_000_000L;
        }

        String describe() {
            return patch == null ? "starting" : "Ver." + patch.version() + ", "
                    + visited * 100 / Math.max(1, patch.changed()) + "%";
        }

        void start() {
            guarded(this::decode);
        }

        /**
         * Runs one step of the job. Whatever escapes it, errors
         * included, ends the job: one left behind would answer "busy"
         * to every later request. The record of the world's Ver. stays
         * as it is, so the same migration can run again.
         */
        private void guarded(Step step) {
            try {
                step.run();
            } catch (Throwable e) {
                plugin.getLogger().log(Level.WARNING, "world migration failed", e);
                fail("internal", "unexpected error: " + e);
            }
        }

        private void decode() {
            report("checking");
            Bukkit.getScheduler().runTaskAsynchronously(plugin, () -> {
                WorldPatch decoded = null;
                String problem = null;
                Path file = dir.resolve(id + ".stsworld");
                try {
                    decoded = WorldPatch.decode(Files.readAllBytes(file));
                    Files.delete(file);
                } catch (IOException e) {
                    problem = e.getMessage() == null ? e.toString() : e.getMessage();
                } catch (Throwable e) {
                    problem = "cannot read the migration file: " + e;
                }
                WorldPatch result = decoded;
                String message = problem;
                if (!plugin.isEnabled()) return;
                Bukkit.getScheduler().runTask(plugin, () -> {
                    if (ended) return;
                    if (result == null) fail("file", message);
                    else guarded(() -> begin(result));
                });
            });
        }

        /** Every check that can refuse the migration without looking at the world's blocks. */
        private void begin(WorldPatch decoded) {
            patch = decoded;
            try {
                State state = State.read(world);
                from = state;
                boolean fits = state.pendingVersion != 0
                        ? state.pendingVersion == patch.version() && state.pendingHash.equals(patch.hash())
                        : up
                                ? state.version == patch.version() - 1 && state.hash.equals(patch.parent())
                                : state.version == patch.version() && state.hash.equals(patch.hash());
                if (!fits) {
                    throw new Refused("version", "the world is at " + state.describe() + "; the migration of Ver."
                            + patch.version() + " does not connect to it");
                }
                if (patch.minSectionY() * 16 < world.getMinHeight()
                        || patch.maxSectionY() * 16 + 15 >= world.getMaxHeight()) {
                    throw new Refused("height", "the drawing leaves the world's height (" + world.getMinHeight() + " to "
                            + (world.getMaxHeight() - 1) + ")");
                }
                blocks = new BlockData[patch.pairs().length + 1];
                BlockData[] palette = new BlockData[patch.palette().size()];
                for (int i = 0; i < palette.length; i++) {
                    try {
                        palette[i] = Bukkit.createBlockData(patch.palette().get(i));
                    } catch (IllegalArgumentException e) {
                        throw new Refused("block", "this server has no such block or state: " + patch.palette().get(i));
                    }
                }
                required = new BlockData[blocks.length];
                for (int i = 1; i < blocks.length; i++) {
                    blocks[i] = palette[patch.pairs()[i - 1][up ? 1 : 0]];
                    // A block outside the drawing may be another one by now, or on another server.
                    if (patch.outside().contains(i)) required[i] = palette[patch.pairs()[i - 1][up ? 0 : 1]];
                }
                target = up
                        ? new State(patch.version(), patch.hash(), 0, "")
                        : new State(patch.version() - 1, patch.parent(), 0, "");
                if (up && !fromScratch && !Files.exists(State.path(world))) {
                    survey(palette);
                } else {
                    startWriting();
                }
            } catch (Refused e) {
                fail(e.code, e.getMessage());
                return;
            } catch (IOException e) {
                fail("state", "cannot read the world's Ver. record: " + e);
                return;
            }
            if (ended) return;
            task = Bukkit.getScheduler().runTaskTimer(plugin, () -> guarded(this::tick), 1L, 1L);
        }

        /**
         * A world without a record is either new, or was built before it
         * had one. Starting over in the latter would undo what players
         * changed, so look at a sample of the drawing first. Air, and
         * blocks that only repeat the base, say nothing either way.
         */
        private void survey(BlockData[] palette) {
            telling = new boolean[blocks.length];
            for (int i = 1; i < blocks.length; i++) {
                Material before = palette[patch.pairs()[i - 1][0]].getMaterial();
                Material after = blocks[i].getMaterial();
                telling[i] = !after.isAir() && after != before;
            }
            List<WorldPatch.ChunkPart> all = patch.chunks();
            int count = Math.min(SURVEY_CHUNKS, all.size());
            chunks = new ArrayList<>(count);
            for (int i = 0; i < count; i++) chunks.add(all.get((int) ((long) i * all.size() / count)));
        }

        private void surveySection(Loaded loaded) {
            int baseY = loaded.in.signed() * 16;
            for (int cell = 0; cell < WorldPatch.SECTION_CELLS;) {
                int run = loaded.in.varint();
                int end = cell + loaded.in.varint();
                if (telling[run]) {
                    Material wanted = blocks[run].getMaterial();
                    surveyed += end - cell;
                    for (int c = cell; c < end; c++) {
                        // States may differ: neighbours and players change them.
                        if (loaded.chunk.getBlock(c & 15, baseY + (c >> 8), (c >> 4) & 15).getType() == wanted) {
                            inPlace++;
                        }
                    }
                }
                cell = end;
            }
        }

        private void startWriting() {
            telling = null;
            chunks = patch.chunks();
            nextChunk = 0;
            try {
                new State(from.version, from.hash, patch.version(), patch.hash()).write(world);
            } catch (IOException e) {
                fail("state", "cannot record the world's Ver.: " + e);
                return;
            }
            plugin.getLogger().info("world migration: Ver." + patch.version() + (up ? " up" : " down")
                    + " on " + world.getName() + ", " + patch.changed() + " block(s)");
        }

        private void tick() throws IOException {
            long deadline = System.nanoTime() + budgetNanos;
            requestChunks();
            if (ended) return;
            while (!ready.isEmpty() && System.nanoTime() < deadline) {
                Loaded loaded = ready.peek();
                if (loaded.sections > 0) {
                    if (telling != null) surveySection(loaded);
                    else writeSection(loaded);
                    loaded.sections--;
                }
                if (loaded.sections == 0) {
                    ready.poll();
                    held--;
                    if (loaded.written != null) loaded.mark = LightMark.from(loaded.written);
                    if (loaded.mark != null) {
                        settling.add(loaded);
                    } else {
                        if (loaded.written != null) unsettled++;
                        release(loaded.chunk);
                    }
                }
            }
            settling.removeIf(this::letGo);
            if (held == 0 && settling.isEmpty() && nextChunk == chunks.size()) {
                if (telling == null) {
                    finish();
                } else if (surveyed > 0 && inPlace * 100 >= surveyed * BUILT_PERCENT) {
                    fail("built", "the world has no recorded Ver., but " + inPlace * 100 / surveyed
                            + "% of the blocks looked at are already as in Ver." + patch.version());
                } else {
                    startWriting();
                }
            } else if (++ticks % STATUS_INTERVAL_TICKS == 0) {
                report(telling == null ? "applying" : "checking");
            }
        }

        private void requestChunks() {
            while (!ended && held < CHUNK_WINDOW && settling.size() < SETTLING_WINDOW && nextChunk < chunks.size()) {
                WorldPatch.ChunkPart part = chunks.get(nextChunk++);
                held++;
                // Light reaches into the chunks around. What it changes there is
                // only saved when they are loaded, too.
                List<CompletableFuture<Chunk>> around = new ArrayList<>(9);
                forEachAround(part.x(), part.z(), (x, z) -> {
                    needed.merge(Chunk.getChunkKey(x, z), 1, Integer::sum);
                    around.add(load(x, z));
                });
                CompletableFuture.allOf(around.toArray(CompletableFuture[]::new)).thenRun(() -> guarded(() -> {
                    if (ended) return;
                    Chunk chunk = world.getChunkAt(part.x(), part.z());
                    ready.add(new Loaded(chunk, new WorldPatch.Reader(patch.cells(), part.offset()), part.sections()));
                }));
            }
        }

        /** Loads a chunk and keeps it; completes on the main thread, at once when it is loaded. */
        private CompletableFuture<Chunk> load(int x, int z) {
            return world.getChunkAtAsync(x, z, true).whenComplete((chunk, error) -> guarded(() -> {
                if (ended) return;
                if (chunk == null) {
                    fail("chunk", "cannot load chunk (" + x + ", " + z + "): " + error);
                    return;
                }
                if (holding.add(Chunk.getChunkKey(x, z))) chunkHolds.hold(world, x, z);
            }));
        }

        private void forEachAround(int x, int z, BiConsumer<Integer, Integer> visit) {
            int reach = telling == null ? 1 : 0; // a survey changes no light
            for (int dx = -reach; dx <= reach; dx++) {
                for (int dz = -reach; dz <= reach; dz++) visit.accept(x + dx, z + dz);
            }
        }

        /** Releases a written chunk once its light is worked out. */
        private boolean letGo(Loaded loaded) {
            if (!loaded.mark.settled()) {
                if (!loaded.mark.overdue()) return false;
                loaded.mark.restore();
                unsettled++;
            }
            release(loaded.chunk);
            return true;
        }

        /** Lets go of a chunk and of those around it, as far as no other one needs them. */
        private void release(Chunk chunk) {
            forEachAround(chunk.getX(), chunk.getZ(), (x, z) -> {
                long key = Chunk.getChunkKey(x, z);
                if (needed.merge(key, -1, (a, b) -> a + b == 0 ? null : a + b) == null && holding.remove(key)) {
                    chunkHolds.release(world, x, z);
                }
            });
        }

        private void writeSection(Loaded loaded) {
            int baseY = loaded.in.signed() * 16;
            for (int cell = 0; cell < WorldPatch.SECTION_CELLS;) {
                int pair = loaded.in.varint();
                BlockData data = blocks[pair];
                int end = cell + loaded.in.varint();
                if (data == null) {
                    cell = end;
                    continue;
                }
                visited += end - cell;
                for (; cell < end; cell++) {
                    Block block = loaded.chunk.getBlock(cell & 15, baseY + (cell >> 8), (cell >> 4) & 15);
                    // Equal blocks stay as they are, contents of chests included.
                    BlockData present = block.getBlockData();
                    if (present.equals(data) || required[pair] != null && !present.equals(required[pair])) continue;
                    // No physics, like paint(): sand stays up, water stays put.
                    Blocks.emptyBefore(data.getMaterial(), block);
                    block.setBlockData(data, false);
                    written++;
                    // Rather air that is part of the drawing: if the server died while
                    // it is lit up, the next try would put it right.
                    if (!loaded.air) {
                        loaded.written = block;
                        loaded.air = data.getMaterial().isAir();
                    }
                }
            }
        }

        private void finish() throws IOException {
            report("saving");
            // The Ver. may only reach the disk after every block has.
            world.save(true);
            target.write(world);
            end();
            if (unsettled > 0) {
                plugin.getLogger().warning("world migration: the light in " + unsettled
                        + " chunk(s) was not worked out in time, and may be wrong there");
            }
            plugin.getLogger().info("world migration: " + world.getName() + " is now Ver." + target.version
                    + " (" + written + " block(s) written)");
            writeStatus(id, "done", world, progress());
        }

        void fail(String code, String message) {
            try {
                end();
            } finally {
                writeFailure(id, patch == null ? null : progress(), code, message);
            }
        }

        private void end() {
            ended = true;
            job = null;
            if (task != null) task.cancel();
            for (Loaded loaded : settling) loaded.mark.restore();
            settling.clear();
            for (long key : holding) chunkHolds.release(world, (int) key, (int) (key >> 32));
            holding.clear();
        }

        private Map<String, Object> progress() {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("done", visited);
            map.put("total", patch.changed());
            map.put("written", written);
            map.put("ticks", ticks);
            map.put("millis", (System.nanoTime() - startedAt) / 1_000_000L);
            return map;
        }

        private void report(String state) {
            writeStatus(id, state, null, patch == null ? Map.of() : progress());
        }
    }

    // ------------------------------------------------------------------
    // Status files
    // ------------------------------------------------------------------

    /** Why a request was turned down; {@code code} is for programs, the message for people. */
    private static final class Refused extends Exception {
        final String code;

        Refused(String code, String message) {
            super(message);
            this.code = code;
        }
    }

    private void writeFailure(String id, Map<String, Object> progress, String code, String message) {
        Map<String, Object> fields = new LinkedHashMap<>();
        if (progress != null) fields.putAll(progress);
        fields.put("code", code);
        fields.put("error", message);
        writeStatus(id, "failed", null, fields);
    }

    /** With a world, the status also says which Ver. it is at. */
    private void writeStatus(String id, String state, World world, Map<String, Object> fields) {
        Map<String, Object> status = new LinkedHashMap<>();
        status.put("id", id);
        status.put("state", state);
        status.putAll(fields);
        try {
            if (world != null) status.put("world", State.read(world).toMap());
        } catch (Refused | IOException e) {
            status.put("state", "failed");
            status.put("code", "state");
            status.put("error", e.getMessage());
        }
        status.put("updatedAt", System.currentTimeMillis());
        Path path = dir.resolve(id + ".status.json");
        Path tmp = dir.resolve(id + ".status.tmp");
        try {
            Files.writeString(tmp, Json.write(status), StandardCharsets.UTF_8);
            replace(tmp, path);
        } catch (IOException e) {
            plugin.getLogger().warning("skript-ts: failed to write " + path + ": " + e.getMessage());
        }
    }

    private static void replace(Path from, Path to) throws IOException {
        try {
            Files.move(from, to, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (AtomicMoveNotSupportedException e) {
            Files.move(from, to, StandardCopyOption.REPLACE_EXISTING);
        }
    }
}
