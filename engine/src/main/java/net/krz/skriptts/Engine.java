package net.krz.skriptts;

import net.krz.skriptts.Commands.ArgMatcher;
import net.krz.skriptts.Texts.ColorState;
import net.krz.skriptts.api.Extension;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.OfflinePlayer;
import org.bukkit.block.Block;
import org.bukkit.boss.BossBar;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Entity;
import org.bukkit.entity.FishHook;
import org.bukkit.entity.Item;
import org.bukkit.entity.Player;
import org.bukkit.event.Cancellable;
import org.bukkit.event.Event;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.entity.EntityExhaustionEvent;
import org.bukkit.event.inventory.FurnaceSmeltEvent;
import org.bukkit.event.player.PlayerBucketEmptyEvent;
import org.bukkit.event.player.PlayerEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.ItemStack;

import java.util.AbstractMap;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.WeakHashMap;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.logging.Level;
import java.util.logging.Logger;

import static net.krz.skriptts.Commands.*;
import static net.krz.skriptts.Items.*;
import static net.krz.skriptts.Texts.*;
import static net.krz.skriptts.Values.*;

/**
 * Interpreter for skript-ts IR programs, covering exactly the v0
 * subset from the project SPEC (README): events join / first join /
 * quit / chat / death, commands with any number of typed arguments
 * (phase 20), the effects
 * send / broadcast / give / teleport / set / add / if-else / loop all
 * players, the documented expressions, and the conditions
 * has permission / is op.
 *
 * Clean-room: every semantic here is specified by the SPEC and locked
 * in by the mineflayer behavior tests. No code is taken from the
 * Skript project (GPL); this engine only shares the *behavior
 * contract* of the subset, the same contract the .sk emitter targets.
 *
 * Value model (plain Java objects):
 *   Player, World, String, Double, Boolean, Location, RuntimeValue
 *   (phase 8), or null (no value).
 * Item expressions evaluate to their type name as a String; items only
 * become real ItemStacks inside the give effect.
 *
 * Phase 6 adds the first engine-builtin addon slice (MundoSK scope:
 * WebSocket client connections and world borders), phase 7 the
 * second (SharpSK scope: named countdown timers) and phase 8 the
 * third (skript-db scope: data source values, parameterized SQL
 * execution with result storage into variables, and the last-error
 * expression). Phase 9 adds the fourth slice (skUtilities scope: the
 * text file core — create / delete / write / append / read files
 * under an engine-confined root, line access, and an existence
 * condition). These four now run as builtin extension constructs
 * registered by the plugin (namespace "skript-ts", see Extensions).
 * Phase 10 adds the fifth slice (Ersatz scope: the PlaceholderAPI
 * bridge), which now also runs as builtin extension constructs.
 * Phase 11 adds core-language comparisons, logic and arithmetic
 * (no addon scope): equality / ordering conditions with Skript's
 * compare semantics, and/or/not composition, and binary arithmetic
 * whose "+" concatenates two texts and whose remainder is the
 * mathematical modulo of Skript's mod() function.
 * Phase 12 adds core-language list variables and the remaining
 * control flow (no addon scope): {name::*} lists whose indices
 * are addressed by their string form — a number and a numeric
 * text are the same index, as probed against the real Skript —
 * with Skript's iteration order (text indices first — numeric
 * texts by value, then alphabetically — then numeric indices
 * ascending; text indices are case-insensitive and stored
 * lowercased, as in Skript), list
 * add (smallest unused positive integer index) / remove (first
 * match) / delete (holes stay), list size, loops over lists,
 * counted loops, numeric range loops, while loops over leaf
 * conditions, and wait — which suspends the rest of the trigger
 * through the continuation-based executor below, matching the
 * timed behavior probed against the real Skript.
 * Phase 13 adds core-language custom functions (no addon scope):
 * user-defined functions with typed parameters (defaults, one
 * trailing plural parameter), return values with declared types,
 * and local variables. Every trigger execution and every function
 * call runs in a Frame: locals ({_name}, function parameters
 * included) live in the frame's own map, isolated from other
 * frames and fresh per call, while globals stay in the variable
 * store — probed against the real Skript 2.17.1 over six rounds
 * (see the project development log), including the wait rule: a
 * wait inside a function resumes the caller immediately with no
 * value, the rest of the body runs detached, and its return is
 * dropped.
 * Phase 14 adds core-language gameplay events (no addon scope):
 * block break / place, right / left click and damage, fired by the
 * plugin's Bukkit listeners with the event's values on the context
 * (event block, event item, attacker, the live damage event).
 * Blocks and items are real values now (Block / ItemStack): they
 * print and compare by their Skript type name ("grass block"),
 * typeOf() reads that name back, and the function type system
 * knows "block", "item" and "entity". Cancellation and the damage
 * amount write through to the underlying Bukkit event, so a
 * cancelled break leaves the block standing and setDamage changes
 * what the victim actually takes.
 * Phase 15 adds core-language text operations (no addon scope):
 * length, fitted substring / first / last, strict character-at,
 * case conversion, split (a list value) and join, the contains /
 * starts-with / ends-with conditions, replace, and the color
 * expressions. Skript 2.17 texts are components; this engine's
 * values stay legacy-coded strings, so color parsing (of literals
 * too — Skript parses literals into components) converts & codes
 * and the named tags to § codes, and the strip expressions remove
 * them. All semantics were probed against the real Skript 2.17.1
 * (see the project development log).
 * Phase 17 adds core-language items, inventories and GUIs (no
 * addon scope): item construction with display names, lore and
 * stack sizes; name / lore / amount reads; meta rewriting of the
 * item a variable holds; virtual chest inventories as values;
 * slot reads and writes; opening and closing inventory views;
 * and the inventory click / close events with their slot indices.
 * Item stacks are real values throughout: the meta expressions
 * materialize ItemStacks, stack equality compares type + amount
 * plus the meta fields both stacks carry (names case-sensitively,
 * lore line by line — probed), and a stack prints as its type
 * name (pluralized above amount 1) plus " named <name>". Display
 * names and lore are components in Skript; here they are carried
 * as §-coded strings converted at the meta boundary, the same
 * model as phase 15's texts.
 * Phase 18 adds core-language world operations and periodical
 * events (no addon scope): block-at and set-block, the location
 * constructor and coordinate reads, vector offsets and relative
 * blocks, world references (worldOf is core since this phase —
 * `world of ...` is plain Skript), the world clock (carried as
 * its "H:MM" text form, the way Skript prints a Time) and
 * weather (carried as its name text), and the periodical
 * trigger, which the plugin schedules on the Bukkit scheduler
 * with the probed rule: first firing one full period after
 * (re)load. Blocks and locations print in Skript's own forms
 * (a block as '<type>' at <center> in world '<name>', a location
 * as "x: ..., yaw: ..., in '<world>'"), and a block's location
 * is its center — all probed against the real Skript 2.17.1.
 * Phase 19 adds core-language player / entity state and effects
 * (no addon scope): health and max health in hearts, food level
 * in drumsticks and saturation unscaled (the original's units,
 * probed against NBT ground truth), game mode as its name text
 * with a bare-literal set form, experience as total points
 * (read through the computed total, written through the total
 * setter; setting the level alone preserves the progress
 * fraction), heal, the generic add / remove changers over the
 * state expressions, potion apply / remove through plain Bukkit
 * calls (defaults probed: level 1, 600 ticks), entity spawning
 * with a server-wide last-spawned value, item drops, and sounds
 * resolved through the registry like the original.
 * Phase 21 adds core-language display effects and boss bars
 * (no addon scope): title / subtitle sends through Adventure's
 * per-part title API in the original's packet order (times,
 * then subtitle, then title — probed raw), where a times part
 * is sent only when at least one timing is given and the rest
 * are filled with the defaults 10 / 70 / 20 ticks, action bar
 * sends, title clear / reset, and Bukkit boss bars as values
 * (create with title / color, title / color / progress writes
 * with the progress clamped to a 0..1 fraction, viewer
 * add / remove, title / progress reads). Boss bars are
 * runtime-only values, dropped on variable save like
 * inventories.
 */
final class Engine extends Evaluator {

    /**
     * One execution frame (phase 13): the local variables of one
     * trigger body or one function call, plus the return state.
     * Frames are shared by every nested block and loop iteration of
     * the same body (locals are body-scoped, as in Skript), and a
     * function call always runs in a fresh frame — locals never
     * leak between callers and callees or between calls. `returned`
     * is set by the return and stop statements; once set, the
     * statement chain unwinds without running any continuation.
     */
    static final class Frame {
        final VariableMap locals = new VariableMap();
        boolean returned;
        Object returnValue;
        /** The node kind of the returned value (for the item/text check). */
        String returnKind;
    }

    /** Execution context: the entities and data the running code is attached to. */
    /** A slot of an inventory (phase 28): the value drag events expose for each affected slot. */
    static final class SlotRef {
        final Inventory inventory;
        final int index;

        SlotRef(Inventory inventory, int index) {
            this.inventory = inventory;
            this.index = index;
        }
    }

    static final class Ctx {
        Player player;      // "player": event player, or the command executor
        Player eventPlayer; // "event-player"
        Player loopPlayer;  // "loop-player" inside loop all players
        Object loopValue;   // "loop-value": element / counter / player of the enclosing loop
        Object loopIndex;   // "loop-index" (a Double or String) inside list loops; null elsewhere
        Entity victim;      // "victim" in death and damage events (any entity)
        Block eventBlock;   // "event-block" in block break/place/click events; null for air clicks
        ItemStack eventItem; // "event-item" in block break/place/click events
        Entity clickedEntity; // "clicked entity" in right clicks on an entity; null otherwise
        Click click; // the hand of a click event, and which handlers it is for; null elsewhere
        Entity attacker;    // "attacker" in damage events caused by an entity; null otherwise
        // Generalized event values (phase 22): the entity an
        // entity pickup / drop is about; in fishing events the
        // caught entity (or the caught Item entity). The same
        // slot backs "hooked entity" in entity-hooked events,
        // where the original gives both names to the one value.
        Entity eventEntity; // "event-entity" / "hooked entity"
        Item droppedItem;   // "event-dropped item": the Item entity of an entity drop / fish catch
        FishHook fishingHook; // "fishing hook" in fishing events
        String fishingState; // "event-fishing state" in fishing events (the Skript state name)
        Inventory eventInventory; // "event-inventory" in inventory click/close events (the view's top inventory)
        String guiEventId; // registered GUI id of the event inventory (feedback B3); null when it is not a tagged script GUI
        BossBar eventBossBar; // "event-bossbar" inside a boss bar creation section (phase 24); null elsewhere
        Double clickedSlot; // "index of event-slot" in inventory click events; null elsewhere
        Double clickedRawSlot; // "raw index of event-slot" in inventory click events; null elsewhere
        List<Object> draggedSlots; // "event-slots" in inventory drag events (SlotRef values); null elsewhere
        ItemStack cursorItem; // the event player's cursor item in inventory click/drag events (engine-only); null when empty
        String clickType; // "click type" in inventory click events; null elsewhere
        Cancellable cancellable; // the Bukkit event being handled, when it can be cancelled
        PlayerEvent connectionEvent; // the live join or quit event (its message); null elsewhere
        EntityDamageEvent damageEvent; // the live damage event (damage get/set); null elsewhere
        Location eventLocation; // "event-location" in move / area events (the destination)
        Location pastEventLocation; // "past event-location" in move / area events (the origin)
        ItemStack smeltSource; // the source stack of a smelt event (the header filter's slot)
        FurnaceSmeltEvent smeltEvent; // the live smelt event (smelted item get/set); null elsewhere
        BlockChange change; // what a bucket, piston, explosion, ... event changes; null elsewhere
        Double foodChange; // by how many drumsticks the food level changes in foodChange events; null elsewhere
        boolean eatingFood; // whether a foodChange event comes from eating; false elsewhere
        String areaName; // "area name" in area enter/leave events (engine-only); null elsewhere
        String chatMessage; // "message" in chat events
        String packStatus;  // resource pack status text in resourcePackStatus events (RP-3); null elsewhere
        List<Object> argValues = List.of(); // parsed command argument values (phase 20); a null entry is an omitted optional
        Map<String, Object> extValues = Map.of(); // values an extension passed to fire() for the running extension event
        EventResults extResults; // answers collected for fireForResults(); null in events fired without results
        String otherwiseKind; // kind of the branch the last otherwise took (read at function boundaries)
        final Frame frame; // locals + return state of the running body

        Ctx() {
            this(new Frame());
        }

        private Ctx(Frame frame) {
            this.frame = frame;
        }

        Ctx copy() {
            Ctx c = new Ctx(frame);
            c.player = player;
            c.eventPlayer = eventPlayer;
            c.loopPlayer = loopPlayer;
            c.loopValue = loopValue;
            c.loopIndex = loopIndex;
            c.victim = victim;
            c.eventBlock = eventBlock;
            c.eventItem = eventItem;
            c.clickedEntity = clickedEntity;
            c.click = click;
            c.attacker = attacker;
            c.eventEntity = eventEntity;
            c.droppedItem = droppedItem;
            c.fishingHook = fishingHook;
            c.fishingState = fishingState;
            c.eventInventory = eventInventory;
            c.guiEventId = guiEventId;
            c.eventBossBar = eventBossBar;
            c.clickedSlot = clickedSlot;
            c.clickedRawSlot = clickedRawSlot;
            c.draggedSlots = draggedSlots;
            c.cursorItem = cursorItem;
            c.clickType = clickType;
            c.cancellable = cancellable;
            c.connectionEvent = connectionEvent;
            c.damageEvent = damageEvent;
            c.eventLocation = eventLocation;
            c.pastEventLocation = pastEventLocation;
            c.smeltSource = smeltSource;
            c.smeltEvent = smeltEvent;
            c.change = change;
            c.foodChange = foodChange;
            c.eatingFood = eatingFood;
            c.areaName = areaName;
            c.chatMessage = chatMessage;
            c.packStatus = packStatus;
            c.argValues = argValues;
            c.extValues = extValues;
            c.extResults = extResults;
            return c;
        }
    }

    /** One deployed resource pack, as indexed from its manifest (RP-3). */
    record PackEntry(String sha1, boolean required) {
    }

    /**
     * Bridge to the server scheduler for the wait statement: run a
     * continuation after a number of ticks, on the main thread.
     */
    interface DelayHost {
        void runLater(long ticks, Runnable task);
    }

    final Variables variables;
    /** The chunks that scripts and world migrations keep loaded. */
    final ChunkHolds chunkHolds = new ChunkHolds();
    /** Once-per-name warnings for item names resolving to no material (paint fills, replace, setBlock). */
    private final MaterialWarnings materialWarnings;
    private List<Map<String, Object>> topLevels = List.of();
    /** The event handlers among them by event, in the order in which they run. */
    private Map<String, List<Map<String, Object>>> handlersByEvent = Map.of();
    /** The same for events that one server event fires together, collected when it first happens. */
    private final Map<List<String>, List<Map<String, Object>>> handlersByEvents = new HashMap<>();
    /** Custom functions (phase 13) by exact, case-sensitive name; overloads share a name. */
    Map<String, List<Map<String, Object>>> functions = Map.of();
    /** Build-time tables (feedback #8) by name: normalized key -> entry value, allocated once per definition at load. */
    Map<String, Map<String, Object>> tables = Map.of();
    /**
     * Whether a player value used as a variable index keys by the
     * player's UUID (true, the default) or by their name (the
     * legacy form). UUID keying means a player who renames keeps
     * their stored data; name keying orphans it under the old
     * name. The plugin sets this from config.json
     * (variables.playerKeysUseUuid) before scripts load. Display
     * is unaffected either way: a player still prints as their
     * name everywhere except inside a storage key.
     */
    private boolean playerKeysUseUuid = true;
    /** Deployed resource packs by namespace (RP-3), installed by the plugin from plugins/skript-ts/packs/*.resourcepack.json. */
    Map<String, PackEntry> packIndex = Map.of();
    DelayHost delayHost;
    /** The entity the most recent spawn created (phase 19); the original's `last spawned entity` is likewise one server-wide value. */
    Entity lastSpawned;
    /**
     * Titles of script-created chest inventories (phase 17), by
     * inventory identity. Bukkit exposes an inventory's title
     * only through a viewer's open view, so an inventory value
     * held in a variable (possibly never opened, or already
     * closed) needs its title remembered here; nameOf consults
     * this registry first and falls back to a viewer's view
     * title. Weak keys: an inventory nobody references any more
     * forgets its title with it.
     */
    final Map<Inventory, String> guiTitles =
            java.util.Collections.synchronizedMap(new WeakHashMap<>());
    /**
     * Command cooldown state (feedback C6): the last successful
     * run of each cooldown command, keyed by command name +
     * player UUID, as epoch milliseconds. Held only in memory —
     * like the original's cooldowns without a `cooldown storage:`
     * entry, the state is forgotten when the program is replaced
     * ({@link #setProgram} clears it, mirroring a script reload).
     * Console senders never appear here: they are never cooled
     * down. Command dispatch runs on the server's main thread, so
     * a plain map is enough.
     */
    private final Map<String, Long> commandCooldownLastUse = new HashMap<>();

    /**
     * Registered GUI ids of tagged script GUIs (feedback B3), by
     * inventory identity: the unspoofable counterpart of
     * {@link #guiTitles}. A title can be copied by any renamed
     * container; this id is assigned by the engine at the tagged
     * open and never read from the inventory itself, so it
     * cannot be forged. Same lifecycle as guiTitles: weak keys
     * forget an inventory nobody references any more, and both
     * registries are cleared together on plugin disable
     * ({@link #clearGuiRegistries()}).
     */
    final Map<Inventory, String> guiIds =
            java.util.Collections.synchronizedMap(new WeakHashMap<>());

    /** The registered GUI id of an inventory, or null when it is not a tagged script GUI. */
    String guiIdOf(Inventory inv) {
        return inv == null ? null : guiIds.get(inv);
    }

    /** Drop both GUI registries (called by the plugin on disable). */
    void clearGuiRegistries() {
        guiTitles.clear();
        guiIds.clear();
    }

    /** Every feature, in the order of {@link Features}. */
    private final List<Feature> features;

    Engine(Variables variables, Logger logger) {
        this(variables, logger, Features::all);
    }

    /** An engine with other features, for the unit checks. */
    Engine(Variables variables, Logger logger, Function<Engine, Feature[]> all) {
        super(logger, new Kinds());
        this.variables = variables;
        this.materialWarnings = new MaterialWarnings(logger);
        this.features = List.of(all.apply(this));
        for (Feature feature : features) feature.register(kinds);
    }

    /** The features that listen to server events. */
    List<Listener> listeners() {
        return features.stream().filter(Listener.class::isInstance).map(Listener.class::cast).toList();
    }

    /** Register what the features add as builtin extension constructs (called by the plugin on enable). */
    void registerBuiltins(Extension on) {
        for (Feature feature : features) feature.registerBuiltins(on);
    }

    /** Tell every feature that a player joins. */
    void playerJoins(Player player) {
        tellFeatures("playerJoins", feature -> feature.playerJoins(player));
    }

    /** Tell every feature that a player leaves. */
    void playerQuits(Player player) {
        tellFeatures("playerQuits", feature -> feature.playerQuits(player));
    }

    /** Tell every feature that the loaded program ends; returns the hooks that failed. */
    List<String> programEnds() {
        return tellFeatures("programEnds", Feature::programEnds);
    }

    /**
     * One feature's failure must not cost the others their cleanup,
     * the scripts their handlers, or the server its variables: it is
     * logged, and the rest goes on.
     */
    private List<String> tellFeatures(String hook, Consumer<Feature> call) {
        List<String> failed = new ArrayList<>();
        for (Feature feature : features) {
            String name = feature.getClass().getSimpleName() + "." + hook;
            if (!attempt(logger, name, () -> call.accept(feature))) failed.add(name);
        }
        return failed;
    }

    /**
     * Run a step that must not keep the next ones from running. Its
     * failure is logged in the form that `verify` looks for
     * (engineFailures in src/cli/engine.ts).
     */
    static boolean attempt(Logger logger, String name, Runnable step) {
        try {
            step.run();
            return true;
        } catch (Throwable t) {
            logger.log(Level.SEVERE, "skript-ts: " + name + " failed", t);
            return false;
        }
    }

    /** Select the variable key form for player indices (called by the plugin on enable). */
    void setPlayerKeysUseUuid(boolean useUuid) {
        this.playerKeysUseUuid = useUuid;
    }

    /** Install the deployed-pack index (called by the plugin on enable and on every script load). */
    void setPackIndex(Map<String, PackEntry> packIndex) {
        this.packIndex = packIndex != null ? packIndex : Map.of();
    }

    /** Install the delay host (called by the plugin on enable). */
    void setDelayHost(DelayHost delayHost) {
        this.delayHost = delayHost;
    }

    /**
     * Install the text-file helper (called by the plugin on enable).
     * Like the database, the file core fires no events back into the
     * engine, so it is held directly rather than through a host
     * interface.
     */
    Extensions extensions;

    /** The extension registry (docs/extensions.md); extension nodes have no handler while it is unset. */
    void setExtensions(Extensions extensions) {
        this.extensions = extensions;
    }

    /**
     * A key/value store view over one variable space (phase 13):
     * the persistent global variables, or one frame's locals. Both
     * use the same key shape ("name" or "name::index"), so scalar
     * and list operations are written once against this interface.
     * Setting a null value removes the key.
     */
    interface Store {
        Object get(String key);
        void set(String key, Object value);
        List<String> keysWithPrefix(String prefix);
        void removePrefix(String prefix);
        /** The smallest whole number from the given one that is no index of the list {base::*}, reserved keys aside. */
        int firstFree(String base, int from);
        /** Whether a key that is not set still has a stored value that must not be overwritten by chance. */
        default boolean isReserved(String key) { return false; }
    }

    /** The store of the persistent global variables. */
    Store globalStore() {
        return new Store() {
            @Override public Object get(String key) { return variables.get(key); }
            @Override public void set(String key, Object value) { variables.set(key, value); }
            @Override public List<String> keysWithPrefix(String prefix) { return variables.keysWithPrefix(prefix); }
            @Override public void removePrefix(String prefix) { variables.removePrefix(prefix); }
            @Override public int firstFree(String base, int from) { return variables.firstFree(base, from); }
            @Override public boolean isReserved(String key) { return variables.isUnread(key); }
        };
    }

    /** The store of one execution frame's local variables. */
    static Store localStore(Ctx ctx) {
        VariableMap locals = ctx.frame.locals;
        return new Store() {
            @Override public Object get(String key) { return Variables.connected(locals.get(key)); }
            @Override public void set(String key, Object value) { locals.set(key, value); }
            @Override public List<String> keysWithPrefix(String prefix) { return locals.keysWithPrefix(prefix); }
            @Override public void removePrefix(String prefix) { locals.removePrefix(prefix); }
            @Override public int firstFree(String base, int from) { return locals.firstFree(base, from); }
        };
    }

    /** The store a variable-ish node addresses: local nodes read the frame, the rest the globals. */
    Store storeFor(Map<String, Object> varNode, Ctx ctx) {
        String k = kind(varNode);
        return "localVariable".equals(k) || "localVariableList".equals(k) ? localStore(ctx) : globalStore();
    }

    /** Replace the running program (flat list of top-level IR nodes, in load order). */
    void setProgram(List<Map<String, Object>> topLevels) {
        this.topLevels = topLevels;
        // Most events have no handler at all, and some come many times
        // per tick (movement), so what belongs to each is found once.
        Map<String, List<Map<String, Object>>> byEvent = new HashMap<>();
        for (Map<String, Object> top : topLevels) {
            if (!"event".equals(kind(top))) continue;
            String event = str(top.get("event"));
            byEvent.computeIfAbsent(event, k -> new ArrayList<>()).add(top);
        }
        for (List<Map<String, Object>> handlers : byEvent.values()) {
            handlers.sort(Comparator.comparingInt(Engine::priorityRank));
        }
        this.handlersByEvent = byEvent;
        this.handlersByEvents.clear();
        // A (re)load forgets command cooldowns, mirroring the
        // original's in-memory cooldowns on a script reload.
        commandCooldownLastUse.clear();
        // Index the custom functions. A duplicate name+signature
        // keeps the first definition (under Skript the later file
        // fails to load with an error and the first one serves);
        // overloads — same name, different parameter types — all
        // register, in declaration order.
        Map<String, List<Map<String, Object>>> byName = new LinkedHashMap<>();
        Set<String> seenSignatures = new HashSet<>();
        for (Map<String, Object> top : topLevels) {
            if (!"function".equals(kind(top))) continue;
            String name = str(top.get("name"));
            if (name == null) continue;
            StringBuilder sig = new StringBuilder(name).append('(');
            for (Object p : list(top.get("params"))) {
                sig.append(str(node(p).get("type"))).append(',');
            }
            sig.append(')');
            if (!seenSignatures.add(sig.toString())) {
                logger.warning("skript-ts: duplicate function '" + sig + "' ignored; the first definition wins");
                continue;
            }
            byName.computeIfAbsent(name, k -> new ArrayList<>()).add(top);
        }
        this.functions = byName;
        // Table definitions (feedback #8): each is allocated
        // once here into a normalized-key map; lookups read
        // through it however many there are. Entry keys take
        // the builder's canonical form (tableEntrySegment), so
        // a literal lookup by "BREAD", 5 or "05" lands on the
        // same entry as under Skript, while a runtime text key
        // is used verbatim (probed on 2.17.1: "05" arriving
        // from a variable misses the 5 entry). A duplicate
        // definition replaces the earlier one;
        // within one, a normalized duplicate keeps its first
        // entry (the builder rejects both at build time, so
        // this only guards hand-written IR).
        Map<String, Map<String, Object>> tableDefs = new LinkedHashMap<>();
        for (Map<String, Object> top : topLevels) {
            if (!"tableDef".equals(kind(top))) continue;
            String rawName = str(top.get("name"));
            if (rawName == null) continue;
            // Table names are storage names, and Skript variable
            // names are case-insensitive, so "Price" and "price"
            // are the same table here too.
            String name = rawName.toLowerCase(java.util.Locale.ROOT);
            if (tableDefs.containsKey(name)) {
                // Under Skript both definitions' on-load triggers
                // run in file order and the later fill replaces
                // the earlier entries, so the later definition
                // wins here too (the builder documents defining
                // each name once).
                logger.warning("skript-ts: duplicate table '" + name + "'; the later definition wins");
            }
            Map<String, Object> entries = new LinkedHashMap<>();
            for (Object pair : list(top.get("entries"))) {
                List<Object> entry = list(pair);
                if (entry.size() != 2) continue;
                String key = str(entry.get(0));
                Object value = entry.get(1);
                if (key == null || value == null) continue;
                entries.putIfAbsent(tableEntrySegment(key), value);
            }
            tableDefs.put(name, entries);
        }
        this.tables = tableDefs;
        // Area definitions (ext-events U3, engine-only): the
        // corner expressions are evaluated once, here at load
        // time, in a blank context (they are location expressions
        // by contract). A definition whose corners do not both
        // evaluate to locations in the same world is dropped with
        // a warning. Tables are built first (above), so a corner
        // may read one.
        List<AreaDef> areas = new ArrayList<>();
        for (Map<String, Object> top : topLevels) {
            if (!"defineArea".equals(kind(top))) continue;
            String name = str(top.get("name"));
            Ctx blank = new Ctx();
            Object c1 = evalExpr(node(top.get("corner1")), blank);
            Object c2 = evalExpr(node(top.get("corner2")), blank);
            if (name == null || !(c1 instanceof Location a) || !(c2 instanceof Location b)
                    || a.getWorld() == null || !a.getWorld().equals(b.getWorld())) {
                logger.warning("skript-ts: defineArea '" + name + "' ignored; its corners are not two locations in one world");
                continue;
            }
            areas.add(new AreaDef(name, a, b));
        }
        this.areaDefs = areas;
    }

    /** A named cuboid area (ext-events U3): the two corners normalized to min/max block coordinates. */
    record AreaDef(String name, Location min, Location max) {
        AreaDef {
            Location a = min;
            Location b = max;
            min = new Location(a.getWorld(),
                    Math.min(a.getBlockX(), b.getBlockX()),
                    Math.min(a.getBlockY(), b.getBlockY()),
                    Math.min(a.getBlockZ(), b.getBlockZ()));
            max = new Location(a.getWorld(),
                    Math.max(a.getBlockX(), b.getBlockX()),
                    Math.max(a.getBlockY(), b.getBlockY()),
                    Math.max(a.getBlockZ(), b.getBlockZ()));
        }

        /** Whether the location's BLOCK position is inside the cuboid (bounds inclusive, world must match). */
        boolean contains(Location loc) {
            return loc.getWorld() != null && loc.getWorld().equals(min.getWorld())
                    && loc.getBlockX() >= min.getBlockX() && loc.getBlockX() <= max.getBlockX()
                    && loc.getBlockY() >= min.getBlockY() && loc.getBlockY() <= max.getBlockY()
                    && loc.getBlockZ() >= min.getBlockZ() && loc.getBlockZ() <= max.getBlockZ();
        }
    }

    private List<AreaDef> areaDefs = List.of();

    /** The loaded program's area definitions, in declaration order. */
    List<AreaDef> areas() {
        return areaDefs;
    }

    /** Whether the program has a handler for the event. */
    boolean handles(String event) {
        return handlersByEvent.containsKey(event);
    }

    /** The program's handlers for the event, in the order in which they run. */
    List<Map<String, Object>> handlers(String event) {
        return handlersByEvent.getOrDefault(event, List.of());
    }

    // ------------------------------------------------------------------
    // Events and commands
    // ------------------------------------------------------------------

    /**
     * Fire an event. A first join matches both "firstJoin" and "join"
     * handlers. Matching handlers run in handler-priority order —
     * lowest, low, normal (the undeclared default), high, highest,
     * monitor — with declaration order inside one level (the sort
     * is stable, see setProgram). A level that begins while the
     * event is cancelled does not run, and neither do the ones after
     * it, monitor included; inside a level every handler runs, also
     * after one of them has cancelled the event. These rules are the contract
     * the transpiled .sk files have under Skript, probed against
     * the real Skript 2.17.1. A click into the air is cancelled from
     * the start and runs all the same, see isCancelled.
     */
    void fireEvent(String event, Ctx ctx, boolean firstJoin) {
        if (firstJoin) fireEvents(ctx, event, "firstJoin");
        else run(handlersByEvent.get(event), ctx);
    }

    /**
     * Fire a server event that is several events to a script. Their
     * handlers share the levels, as they do under Skript (probed with
     * `on bucket fill` and `on break`).
     */
    void fireEvents(Ctx ctx, String... events) {
        run(handlersByEvents.computeIfAbsent(List.of(events), this::handlersOf), ctx);
    }

    /** The handlers of these events together, in the order in which they run. */
    private List<Map<String, Object>> handlersOf(List<String> events) {
        List<Map<String, Object>> handlers = new ArrayList<>();
        for (Map<String, Object> top : topLevels) {
            if ("event".equals(kind(top)) && events.contains(str(top.get("event")))) handlers.add(top);
        }
        handlers.sort(Comparator.comparingInt(Engine::priorityRank));
        return handlers;
    }

    private void run(List<Map<String, Object>> loaded, Ctx ctx) {
        if (loaded == null) return;
        List<Map<String, Object>> handlers = new ArrayList<>();
        for (Map<String, Object> top : loaded) {
            if (filterMatches(top, ctx)) handlers.add(top);
        }
        int slot = -1;
        for (Map<String, Object> top : handlers) {
            int rank = priorityRank(top);
            if (rank != slot && isCancelled(ctx.cancellable)) break;
            slot = rank;
            execBlock(list(top.get("body")), ctx);
        }
    }

    /**
     * Whether an event is cancelled for the handlers that have not run
     * yet. A click into the air reports itself cancelled from the start,
     * as it has no block to use, and its handlers still run: a click
     * counts as cancelled when neither the block nor the item in hand is
     * used (both probed against the real Skript 2.17.1).
     */
    static boolean isCancelled(Cancellable event) {
        if (event instanceof PlayerInteractEvent click) {
            return click.useItemInHand() == Event.Result.DENY && click.useInteractedBlock() == Event.Result.DENY;
        }
        return event != null && event.isCancelled();
    }

    /**
     * Run the script handlers of an extension event (fired by an
     * extension plugin through the API): every extEvent top-level
     * with this id whose literal arguments the matcher accepts, in
     * the same priority order as the core events.
     */
    int fireExtensionEvent(String id, Player player, Map<String, Object> values,
            Predicate<Map<String, Object>> argsMatch, Map<String, Object> results) {
        List<Map<String, Object>> handlers = new ArrayList<>();
        for (Map<String, Object> top : topLevels) {
            if (!"extEvent".equals(kind(top)) || !id.equals(str(top.get("id")))) continue;
            boolean match;
            try {
                match = argsMatch.test(literalArgs(top));
            } catch (RuntimeException e) {
                logger.warning("skript-ts: extension event '" + id + "' matcher failed: " + e);
                match = false;
            }
            if (match) handlers.add(top);
        }
        handlers.sort(Comparator.comparingInt(Engine::priorityRank));
        EventResults collected = results == null ? null : new EventResults(results);
        Map<String, Object> fixedValues = java.util.Collections.unmodifiableMap(new HashMap<>(values));
        try {
            for (Map<String, Object> top : handlers) {
                Ctx ctx = new Ctx();
                ctx.player = player;
                ctx.eventPlayer = player;
                ctx.extValues = fixedValues;
                ctx.extResults = collected;
                execBlock(list(top.get("body")), ctx);
            }
        } finally {
            // A handler that waited answers too late: its later
            // setEventResult calls must not touch the returned map.
            if (collected != null) collected.open = false;
        }
        return handlers.size();
    }

    /** The literal arguments of each loaded handler of an extension event, in declaration order. */
    List<Map<String, Object>> extensionHandlerArgs(String id) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> top : topLevels) {
            if ("extEvent".equals(kind(top)) && id.equals(str(top.get("id")))) out.add(literalArgs(top));
        }
        return java.util.Collections.unmodifiableList(out);
    }

    /** A handler's literal arguments (expression slots left out), read-only. */
    private static Map<String, Object> literalArgs(Map<String, Object> top) {
        Map<String, Object> args = new LinkedHashMap<>();
        if (top.get("args") instanceof Map<?, ?> raw) {
            for (Map.Entry<?, ?> e : raw.entrySet()) {
                Object v = e.getValue();
                if (v instanceof Map<?, ?>) continue;
                args.put(String.valueOf(e.getKey()),
                        v instanceof List<?> l ? java.util.Collections.unmodifiableList(new ArrayList<>(l)) : v);
            }
        }
        return java.util.Collections.unmodifiableMap(args);
    }

    /** The answers of one fireForResults() dispatch; closed once the dispatch returns. */
    static final class EventResults {
        final Map<String, Object> map;
        boolean open = true;

        EventResults(Map<String, Object> map) {
            this.map = map;
        }
    }

    /**
     * The dispatch rank of a handler's declared priority. Probed
     * subtlety (r7, real Skript 2.17.1): a handler with NO priority
     * declared dispatches in the HIGH slot (rank 3), not the normal
     * one — only an explicit "normal" lands at rank 2. The stable
     * sort in setProgram keeps declaration order within a slot, so
     * undeclared and explicit-high handlers interleave by
     * declaration order exactly as under Skript.
     */
    private static int priorityRank(Map<String, Object> top) {
        if (top.get("priority") instanceof String p) {
            return switch (p) {
                case "lowest" -> 0;
                case "low" -> 1;
                case "high" -> 3;
                case "highest" -> 4;
                case "monitor" -> 5;
                default -> 2;
            };
        }
        return 3;
    }

    /**
     * The filtered event forms (phase 16): a handler carrying an
     * IR "filter" runs only when every filtered slot matches the
     * event's values by Skript type name — the engine counterpart
     * of Skript's own "on break of stone" header matching. A slot
     * whose value the event does not have (an attacker filter on
     * environmental damage, a block filter on an air click) never
     * matches. The "of" slot reads the block for break/place and
     * the item for pickup/drop, mirroring the headers.
     */
    private boolean filterMatches(Map<String, Object> top, Ctx ctx) {
        Map<?, ?> filter = top.get("filter") instanceof Map<?, ?> given ? given : null;
        if (ctx.click != null && !ctx.click.isFor(filter == null ? null : filter.get("hand"))) return false;
        if (filter == null) return true;
        String ev = str(top.get("event"));
        if (filter.get("ofTypes") instanceof List<?> names) {
            // An emptied bucket places its liquid, but no "of" slot
            // names it (probed: `on place of water` stays silent).
            if (ctx.cancellable instanceof PlayerBucketEmptyEvent) return false;
            // The smelt "of" slot matches the SOURCE item (probed
            // against the real Skript 2.17.1), not the furnace
            // block the generic event-item carries there.
            Object value = "smelt".equals(ev) ? ctx.smeltSource
                    : ("pickup".equals(ev) || "drop".equals(ev)
                    || "entityPickup".equals(ev) || "entityDrop".equals(ev))
                    ? ctx.eventItem
                    // A frame or painting is broken and placed under its own name (probed).
                    : ctx.eventBlock == null && ctx.change != null ? ctx.change.hanging : ctx.eventBlock;
            if (!typeListMatches(names, value)) return false;
        }
        if (filter.get("causes") instanceof List<?> causes
                && (ctx.change == null || !causes.contains(ctx.change.cause))) return false;
        if (filter.get("victimTypes") instanceof List<?> names && !typeListMatches(names, ctx.victim)) return false;
        if (filter.get("attackerTypes") instanceof List<?> names && !typeListMatches(names, ctx.attacker)) return false;
        if (filter.get("onTypes") instanceof List<?> names && !typeListMatches(names, ctx.eventBlock)) return false;
        if (filter.get("onEntityTypes") instanceof List<?> names && !typeListMatches(names, ctx.clickedEntity)) return false;
        if (filter.get("withTypes") instanceof List<?> names && !typeListMatches(names, ctx.eventItem)) return false;
        if (filter.get("reasons") instanceof List<?> names && !(ctx.cancellable instanceof EntityExhaustionEvent event
                && names.contains(event.getExhaustionReason().name().toLowerCase(Locale.ROOT).replace('_', ' ')))) return false;
        return true;
    }

    /** Whether the value's Skript type name is one of the filter's names (compared in the same normalized form). */
    private static boolean typeListMatches(List<?> names, Object value) {
        if (value == null) return false;
        String actual = typeNameOf(value);
        if (actual == null) return false;
        for (Object name : names) {
            if (!(name instanceof String s)) continue;
            String written = s.trim().replace('_', ' ');
            if (written.equalsIgnoreCase(actual) || isEntityNamed(value, written)) return true;
        }
        return false;
    }

    void runCommand(Map<String, Object> node, CommandSender sender, String label, String[] args) {
        String input = args.length == 0 ? label : label + " " + String.join(" ", args);
        // Permission gate (probed against the real Skript 2.17.1):
        // a sender without the declared permission cannot address
        // the command at all — the attempt fails exactly like an
        // unknown command. The original's "permission message"
        // entry is deprecated there and never delivered, so there
        // is nothing else to send.
        if (node.get("permission") instanceof String permission && !sender.hasPermission(permission)) {
            rejectAsUnknownCommand(sender, input);
            return;
        }
        // Executable-by gate (feedback C6): "players" rejects
        // non-player senders and "console" rejects player senders,
        // with the same unknown-command failure as the permission
        // gate above; "both" / absent allows every sender.
        if (node.get("executableBy") instanceof String executableBy) {
            boolean isPlayer = sender instanceof Player;
            if (("players".equals(executableBy) && !isPlayer)
                    || ("console".equals(executableBy) && isPlayer)) {
                rejectAsUnknownCommand(sender, input);
                return;
            }
        }
        List<Map<String, Object>> specs = new ArrayList<>();
        if (node.get("args") instanceof List<?> rawSpecs) {
            for (Object raw : rawSpecs) {
                if (raw instanceof Map<?, ?>) specs.add(node(raw));
            }
        }
        String usage = node.get("usage") instanceof String u ? u : null;
        ArgMatcher matcher = new ArgMatcher(specs, args, label, input, usage);
        List<Object> values = matcher.match();
        if (values == null) {
            matcher.sendError(sender);
            return;
        }
        // Cooldown gate (feedback C6), checked only once the
        // invocation is known to be executable (permission,
        // executable-by and argument parsing all passed — a failed
        // invocation neither starts nor is blocked by a cooldown).
        // Per (command name, player UUID); console senders are
        // never cooled down, and holders of the cooldown-bypass
        // permission skip the check (and leave no timestamp). A
        // blocked run does not run the body and sends the declared
        // cooldown message, with the usual text color parsing but
        // NO placeholder substitution — the original's
        // %remaining time% / %elapsed time% forms stay literal in
        // this version (documented in docs/reference.md). With no
        // declared message a blocked run is silent. A run that is
        // not blocked records its timestamp before the body runs.
        if (sender instanceof Player p && node.get("cooldown") instanceof Number cooldown) {
            String bypass = node.get("cooldownBypass") instanceof String b ? b : null;
            if (bypass == null || !p.hasPermission(bypass)) {
                long cooldownMs = Math.round(cooldown.doubleValue() * 1000.0);
                String key = str(node.get("name")) + "\n" + p.getUniqueId();
                long now = System.currentTimeMillis();
                Long last = commandCooldownLastUse.get(key);
                if (last != null && now - last < cooldownMs) {
                    if (node.get("cooldownMessage") instanceof String message) {
                        sender.sendMessage(LEGACY.deserialize(colorize(withNewlines(message))));
                    }
                    return;
                }
                commandCooldownLastUse.put(key, now);
            }
        }
        Ctx ctx = new Ctx();
        if (sender instanceof Player p) {
            ctx.player = p;
            ctx.eventPlayer = p;
        }
        ctx.argValues = values;
        execBlock(list(node.get("body")), ctx);
    }

    /**
     * The periodical top-levels of the loaded program (phase 18),
     * in declaration order. The plugin owns their scheduling (a
     * repeating Bukkit task per trigger, first firing one full
     * period after load — the rule probed against the real
     * Skript, whose reload likewise re-anchors the schedule).
     */
    List<Map<String, Object>> periodicals() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> top : topLevels) {
            if ("periodical".equals(kind(top))) out.add(top);
        }
        return out;
    }

    /**
     * Run the scripts' onLoad handlers, in declaration order. Each has
     * a blank context, and a failure in one does not stop the others.
     */
    void runLoadHandlers() {
        for (Map<String, Object> top : topLevels) {
            if (!"event".equals(kind(top)) || !"load".equals(top.get("event"))) continue;
            attempt(logger, "onLoad", () -> execBlock(list(top.get("body")), new Ctx()));
        }
    }

    /**
     * Run one periodical firing: the body executes in a blank
     * context — no event values, a fresh frame — like a function
     * body (the original's periodical has no event context).
     */
    void runPeriodical(Map<String, Object> top) {
        execBlock(list(top.get("body")), new Ctx());
    }

    // ------------------------------------------------------------------
    // Statements
    // ------------------------------------------------------------------

    private void execBlock(List<Object> body, Ctx ctx) {
        execRange(body, 0, ctx, () -> {
        });
    }

    /**
     * Execute the statements from index {@code start}, then run
     * {@code done}. Statement execution is continuation-based: a
     * statement receives the continuation of everything that
     * follows it (the rest of its block, then the rest of every
     * enclosing block, through the nested {@code done} chain), and
     * a wait suspends that chain through the delay host. This is
     * what makes a wait delay not just the next statement but the
     * rest of enclosing if branches, the remaining loop iterations
     * and the statements after the loop — Skript's continuation
     * semantics, verified with timed probes against the real
     * Skript 2.17.1. Synchronous statements invoke their
     * continuation before returning, so plain programs run exactly
     * as the old sequential executor ran them.
     *
     * The chain is trampolined, not recursive (feedback G1): each
     * statement receives a one-shot continuation that records
     * whether it fired while its handler was still on the stack. A
     * synchronous firing just lets this loop advance to the next
     * statement — the stack stays flat no matter how many
     * statements run — while a firing after a wait suspension
     * re-enters execRange at the resume point on the (shallow)
     * scheduler stack that resumed the wait. A return/stop never
     * fires its continuation, so this method then returns at once
     * and every enclosing continuation unwinds silently, exactly
     * as the recursive form unwound.
     */
    void execRange(List<Object> body, int start, Ctx ctx, Runnable done) {
        int i = start;
        while (i < body.size()) {
            Object raw = body.get(i);
            i++;
            if (!(raw instanceof Map<?, ?>)) continue;
            Map<String, Object> stmt = node(raw);
            if ("wait".equals(kind(stmt)) || "waitFor".equals(kind(stmt))) {
                long ticks = "waitFor".equals(kind(stmt))
                        ? waitForTicks(stmt, ctx)
                        : waitTicks(stmt, ctx);
                if (ticks <= 0) continue;
                if (delayHost == null) {
                    logger.warning("skript-ts: wait without a delay host installed");
                    continue;
                }
                final int resume = i;
                delayHost.runLater(ticks, () -> execRange(body, resume, ctx, done));
                return;
            }
            Kinds.Statement handler = kinds.statements.get(kind(stmt));
            if (handler == null) {
                logger.warning("skript-ts: unknown statement kind '" + kind(stmt) + "'");
                continue;
            }
            final int resume = i;
            final boolean[] invoked = { false };
            final boolean[] inCall = { true };
            handler.exec(stmt, ctx, () -> {
                if (invoked[0]) return;
                invoked[0] = true;
                if (inCall[0]) return;
                // The statement suspended below us (a wait inside
                // a nested block or loop) and has now completed on
                // the scheduler stack: continue the rest of this
                // range from here.
                execRange(body, resume, ctx, done);
            });
            inCall[0] = false;
            if (!invoked[0]) {
                // Either the statement suspended and its
                // continuation above re-enters when it completes,
                // or a return/stop unwound the trigger and the
                // continuation never fires at all.
                return;
            }
        }
        done.run();
    }

    /** A waitFor statement's delay in ticks: the expression's timespan value (a number counts as ticks; no value waits not at all). */
    private long waitForTicks(Map<String, Object> stmt, Ctx ctx) {
        Object value = evalExpr(node(stmt.get("value")), ctx);
        if (value instanceof Timespan timespan) {
            return timespan.toTicks();
        }
        if (value instanceof Number number) {
            return Math.max(0, Math.round(number.doubleValue()));
        }
        return 0;
    }

    /** The wait duration of a wait statement in ticks (0 for a missing or non-numeric amount). */
    private long waitTicks(Map<String, Object> stmt, Ctx ctx) {
        Object amount = evalExpr(node(stmt.get("amount")), ctx);
        if (!(amount instanceof Number n)) return 0;
        double perUnit = switch (str(stmt.get("unit"))) {
            case "seconds" -> 20.0;
            case "minutes" -> 1200.0;
            default -> 1.0; // ticks
        };
        return Math.max(0, Math.round(n.doubleValue() * perUnit));
    }

    // ------------------------------------------------------------------
    // Text rendering and value formatting
    // ------------------------------------------------------------------

    /**
     * A text as the script holds it. Its codes and tags stay as they
     * are written, and count as characters (probed).
     */
    String renderText(Map<String, Object> text, Ctx ctx) {
        return switch (kind(text)) {
            case "string" -> str(text.get("value"));
            case "format" -> renderParts(list(text.get("parts")), ctx);
            default -> stringify(evalExpr(text, ctx));
        };
    }

    /** The expressions whose value is formatted already: the original reads no tags in them again (probed). */
    private static final Set<String> FORMATTED = Set.of(
            "bossBarTitleOf", "chatMessage", "coloredText", "customNameOf", "formattedText", "loreOf", "nameOf",
            "sidebarLine", "sidebarTitle", "textOfDisplay");

    /**
     * The value for a place that shows a text: a message, a name, a
     * title. This is where the original reads codes and tags, also
     * those that came from a player or that only the joined text has
     * (all probed). The result has § codes.
     */
    Object evalShown(Map<String, Object> expr, Ctx ctx) {
        String kind = kind(expr);
        if (kind.equals("string") || kind.equals("format")) {
            String text = renderText(expr, ctx);
            return text == null ? null : colorize(isWritten(expr) ? withNewlines(text) : text);
        }
        Object value = evalExpr(expr, ctx);
        if (FORMATTED.contains(kind)) return value;
        if (value instanceof String text) return colorize(text);
        return value instanceof List<?> ? colorize(stringify(value)) : value;
    }

    /** Whether the script writes the whole text out, with no value in it: only there <newline> counts (probed). */
    private static boolean isWritten(Object part) {
        if (!(part instanceof Map<?, ?>)) return true;
        Map<String, Object> node = node(part);
        return switch (kind(node)) {
            case "string", "number" -> true;
            case "format" -> list(node.get("parts")).stream().allMatch(Engine::isWritten);
            default -> false;
        };
    }

    /** evalShown as a text; "" without a value. */
    String shownText(Map<String, Object> text, Ctx ctx) {
        return stringify(evalShown(text, ctx));
    }

    /**
     * The parts of a format as one text. Codes and tags are read later,
     * in the whole of it: a code at the end of a part formats the next
     * one, and parts can make a tag together (probed).
     */
    private String renderParts(List<Object> parts, Ctx ctx) {
        StringBuilder sb = new StringBuilder();
        for (Object part : parts) {
            Map<String, Object> node = part instanceof Map<?, ?> ? node(part) : Map.of();
            String written = part instanceof String s ? s : "string".equals(kind(node)) ? str(node.get("value")) : null;
            if (written != null) {
                sb.append(written);
            } else if ("format".equals(kind(node))) {
                sb.append(renderParts(list(node.get("parts")), ctx));
            } else if ("number".equals(kind(node))) {
                sb.append(writtenNumber(node));
            } else if (!node.isEmpty()) {
                Object value = evalExpr(node, ctx);
                String text = stringifyText(value);
                boolean raw = (value instanceof String || value instanceof List<?>) && !FORMATTED.contains(kind(node));
                sb.append(raw ? text : escapeTags(text));
            }
        }
        return sb.toString();
    }

    /**
     * A text for an extension: codes and tags that the script wrote
     * out are read, and values stay as they are, as they may go to a
     * place that knows neither.
     */
    String renderForExtension(Map<String, Object> text, Ctx ctx) {
        StringBuilder sb = new StringBuilder();
        appendParts(List.of(text), ctx, new ColorState(), sb);
        return stripTrailingCodes(sb.toString());
    }

    private void appendParts(List<Object> parts, Ctx ctx, ColorState state, StringBuilder sb) {
        for (Object part : parts) {
            if (part instanceof String s) {
                colorizeInto(withNewlines(s), state, sb);
            } else if (part instanceof Map<?, ?>) {
                Map<String, Object> partNode = node(part);
                switch (kind(partNode)) {
                    case "string" -> {
                        String v = str(partNode.get("value"));
                        if (v != null) colorizeInto(withNewlines(v), state, sb);
                    }
                    case "format" -> appendParts(list(partNode.get("parts")), ctx, state, sb);
                    case "number" -> sb.append(writtenNumber(partNode));
                    default -> sb.append(stringifyText(evalExpr(partNode, ctx)));
                }
            }
        }
    }

    /**
     * Variable storage key: "name" or "name::index". Names and text
     * indices are lowercased, matching Skript (its variable store
     * is case-insensitive: {l::"B"} and {l::"b"} are one entry, and
     * a player-named index does not depend on the name's case). A
     * player index keys by UUID by default — see indexSegment.
     */
    String varKey(Map<String, Object> varNode, Ctx ctx) {
        String name = str(varNode.get("name")).toLowerCase(Locale.ROOT);
        Object indices = varNode.get("indices");
        if (indices instanceof List<?> list && !list.isEmpty()) {
            // Multi-level variable (ext-varindex): join each
            // segment with "::", applying indexSegment per segment
            // so a player segment keys by UUID, a numeric text
            // canonicalizes, etc., exactly as for a single index.
            StringBuilder sb = new StringBuilder(name);
            for (Object seg : list) {
                sb.append("::").append(indexSegment(node(seg), ctx));
            }
            return sb.toString();
        }
        Object index = varNode.get("index");
        if (index == null) return name;
        return name + "::" + indexSegment(node(index), ctx);
    }

    private String indexSegment(Map<String, Object> index, Ctx ctx) {
        return "number".equals(kind(index)) ? writtenNumber(index) : indexSegment(evalExpr(index, ctx));
    }

    /**
     * A number written out in the script, as a part of a text or as
     * an index: it keeps all its decimals ("0.005"), where a number
     * that was worked out is rounded to two (probed).
     */
    private static String writtenNumber(Map<String, Object> node) {
        double value = ((Number) node.get("value")).doubleValue();
        return value == Math.rint(value)
                ? formatNumber(value)
                : java.math.BigDecimal.valueOf(value).toPlainString();
    }

    /** The storage base of a list variable (its name, lowercased like variable names). */
    static String listBase(String name) {
        return name.toLowerCase(Locale.ROOT);
    }

    /**
     * The storage segment for one variable index: the index's
     * string form, canonicalized. A number stores as its plain
     * form ("5", "2.5"), and a text index that reads as a number
     * stores as that number's form too — verified against the
     * real Skript 2.17.1, where an entry set through a numeric
     * expression index is read back through the text "5", i.e.
     * expression indices address entries by their string form.
     * Other texts store lowercased (Skript's variable store is
     * case-insensitive). (Indices written as quoted literals in
     * hand-written .sk text are a different node in Skript — its
     * name keeps the quotes — but the emitter only ever produces
     * expression indices, so that world is unreachable here.)
     *
     * A player index stores as the player's UUID while
     * playerKeysUseUuid holds (the default): the same segment the
     * original produces with its "use player UUIDs in variable
     * names" setting, so {growth::%player%} survives a rename.
     * With the legacy name form selected, a player index goes
     * through the string form like any other value (their name,
     * lowercased — including the numeric-name canonicalization
     * above, so a player named "42" keys as the number 42).
     */
    String indexSegment(Object index) {
        if (index == null) return "";
        if (index instanceof Number n) return formatNumber(n.doubleValue());
        if (playerKeysUseUuid && index instanceof OfflinePlayer op) {
            // Player is an OfflinePlayer; both key by UUID here.
            return op.getUniqueId().toString();
        }
        String s = stringify(index).toLowerCase(Locale.ROOT);
        Double numeric = parseNumberText(s);
        return numeric != null ? formatNumber(numeric) : s;
    }

    /**
     * The storage segment of a table entry key: the builder's
     * canonical form, which the emitted .sk writes bare. Entry
     * keys are literals, so numeric texts canonicalize exactly
     * as the builder reads them (JavaScript Number): "05" and
     * "0x10" land on "5" and "16", while "1d" — a number to
     * Double.parseDouble but not to JavaScript — stays "1d".
     * Other texts store lowercased.
     */
    static String tableEntrySegment(String key) {
        Double numeric = parseJsFiniteNumber(key);
        return numeric != null ? tableFormatNumber(numeric) : key.toLowerCase(Locale.ROOT);
    }

    /** The segment of a literal table lookup key (a string or number node): the entry form it addresses in the .sk. */
    static String tableLiteralSegment(Object key) {
        if (key instanceof Number n) return tableFormatNumber(n.doubleValue());
        if (key instanceof String s) return tableEntrySegment(s);
        return String.valueOf(key).toLowerCase(Locale.ROOT);
    }

    /**
     * The segment of a runtime table lookup key, matching what
     * the emitted .sk does with an expression index: a number
     * stores in its plain form, any other value in its text
     * form lowercased, verbatim — a numeric text arriving from
     * a variable is NOT canonicalized ("05" misses the 5
     * entry, probed on Skript 2.17.1), unlike a literal key.
     */
    String tableRuntimeSegment(Object key) {
        if (key == null) return "";
        if (key instanceof Number n) return formatNumber(n.doubleValue());
        if (playerKeysUseUuid && key instanceof OfflinePlayer op) {
            return op.getUniqueId().toString();
        }
        return stringify(key).toLowerCase(Locale.ROOT);
    }

    /** The builder's table number form: whole numbers bare below 1e15, others at most two decimals (or JS exponential at 1e21+). */
    private static String tableFormatNumber(double n) {
        if (Double.isFinite(n) && n == Math.rint(n) && Math.abs(n) < 1e15) {
            return Long.toString((long) n);
        }
        if (!Double.isFinite(n)) return formatNumber(n);
        if (Math.abs(n) >= 1e21) return jsExponential(n);
        // JavaScript's toFixed rounds the exact binary value
        // (1.005 -> "1.00"), which String.format's decimal
        // rounding does not (it prints "1.01"), so round the
        // exact value the way toFixed does.
        String formatted = new java.math.BigDecimal(n)
                .setScale(2, java.math.RoundingMode.HALF_UP).toPlainString();
        if (formatted.indexOf('.') >= 0) {
            formatted = formatted.replaceAll("0+$", "").replaceAll("\\.$", "");
        }
        // JavaScript's toFixed keeps the sign of a value that
        // rounds to zero ("-0.001" -> "-0"); BigDecimal has no
        // negative zero, so restore it.
        if (formatted.equals("0") && n < 0) return "-0";
        return formatted;
    }

    /** JavaScript's Number-to-string exponential form, as `toFixed` falls back to it at 1e21 and above. */
    private static String jsExponential(double n) {
        String raw = Double.toString(n);
        int e = raw.indexOf('E');
        if (e < 0) return raw;
        String mantissa = raw.substring(0, e).replaceAll("\\.0$", "").replaceAll("0+$", "").replaceAll("\\.$", "");
        int exponent = Integer.parseInt(raw.substring(e + 1));
        return mantissa + "e" + (exponent < 0 ? "-" : "+") + Math.abs(exponent);
    }

    /**
     * The finite number JavaScript's Number() reads from this
     * text, or null: decimal forms, 0x/0b/0o integers and a
     * sign are numbers; suffixes ("1d"), underscores, hex
     * floats and non-finite results are not. Surrounding
     * JavaScript whitespace is trimmed.
     */
    private static Double parseJsFiniteNumber(String s) {
        if (s == null) return null;
        String t = trimJsWhitespace(s);
        if (t.isEmpty()) return null;
        int start = 0;
        boolean negative = false;
        if (t.charAt(0) == '+' || t.charAt(0) == '-') {
            negative = t.charAt(0) == '-';
            start = 1;
            if (t.length() == 1) return null;
        }
        String rest = t.substring(start);
        if (rest.equals("Infinity")) return null;
        if (rest.length() > 2 && rest.charAt(0) == '0') {
            char kind = rest.charAt(1);
            int radix = kind == 'x' || kind == 'X' ? 16
                    : kind == 'b' || kind == 'B' ? 2
                    : kind == 'o' || kind == 'O' ? 8 : 0;
            if (radix != 0) {
                // JavaScript signs only the decimal form:
                // Number("-0x10") is NaN, so a signed radix
                // form is a text key here, not a number.
                if (start > 0) return null;
                String digits = rest.substring(2);
                for (int i = 0; i < digits.length(); i++) {
                    if (Character.digit(digits.charAt(i), radix) < 0) return null;
                }
                double value = new java.math.BigInteger(digits, radix).doubleValue();
                if (!Double.isFinite(value)) return null;
                return negative ? -value : value;
            }
        }
        // Decimal grammar: digits with an optional fraction, or
        // a fraction, then an optional exponent — at least one
        // digit overall. Validated by hand so Java-only forms
        // ("1d", hex floats) never reach Double.parseDouble.
        int i = 0;
        int digits = 0;
        while (i < rest.length() && rest.charAt(i) >= '0' && rest.charAt(i) <= '9') {
            i++;
            digits++;
        }
        if (i < rest.length() && rest.charAt(i) == '.') {
            i++;
            while (i < rest.length() && rest.charAt(i) >= '0' && rest.charAt(i) <= '9') {
                i++;
                digits++;
            }
        }
        if (digits == 0) return null;
        if (i < rest.length() && (rest.charAt(i) == 'e' || rest.charAt(i) == 'E')) {
            i++;
            if (i < rest.length() && (rest.charAt(i) == '+' || rest.charAt(i) == '-')) i++;
            int exponentDigits = 0;
            while (i < rest.length() && rest.charAt(i) >= '0' && rest.charAt(i) <= '9') {
                i++;
                exponentDigits++;
            }
            if (exponentDigits == 0) return null;
        }
        if (i != rest.length()) return null;
        try {
            double value = Double.parseDouble(t);
            return Double.isFinite(value) ? value : null;
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    /** Trim the whitespace JavaScript's Number() trims (StringNumericLiteral). */
    private static String trimJsWhitespace(String s) {
        int start = 0;
        int end = s.length();
        while (start < end && isJsWhitespace(s.charAt(start))) start++;
        while (end > start && isJsWhitespace(s.charAt(end - 1))) end--;
        return s.substring(start, end);
    }

    private static boolean isJsWhitespace(char c) {
        return c == ' ' || (c >= '\t' && c <= '\r') || c == '\u00a0' || c == '\u1680'
                || (c >= '\u2000' && c <= '\u200a') || c == '\u2028' || c == '\u2029'
                || c == '\u202f' || c == '\u205f' || c == '\u3000' || c == '\ufeff';
    }

    /** Inverse of indexSegment: a numeric segment decodes to a number, anything else to text. */
    static Object decodeIndex(String segment) {
        Double n = parseNumberText(segment);
        return n != null ? n : segment;
    }

    /** Parse a finite number from text, or null (used for index typing and ordering). */
    private static Double parseNumberText(String s) {
        if (s == null || !looksLikeNumber(s)) return null;
        try {
            double d = Double.parseDouble(s);
            return Double.isFinite(d) ? d : null;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * Whether Double.parseDouble might read this text as a finite
     * number. Most text indices (names, UUIDs) are no numbers, and
     * an exception for each costs microseconds, more the deeper the
     * stack is. May say yes to a text that is none, never the other
     * way round; NumberTextsTest compares the two.
     */
    private static boolean looksLikeNumber(String s) {
        int i = 0;
        int end = s.length();
        // The same characters that String.trim removes.
        while (i < end && s.charAt(i) <= ' ') i++;
        while (end > i && s.charAt(end - 1) <= ' ') end--;
        if (i < end && isSign(s.charAt(i))) i++;
        // Hexadecimal: rare, so leave it to the parser.
        if (i + 1 < end && s.charAt(i) == '0' && (s.charAt(i + 1) | 32) == 'x') return true;
        int start = i;
        i = skipDigits(s, i, end);
        int digits = i - start;
        if (i < end && s.charAt(i) == '.') {
            start = ++i;
            i = skipDigits(s, i, end);
            digits += i - start;
        }
        if (digits == 0) return false;
        if (i < end && (s.charAt(i) | 32) == 'e') {
            i++;
            if (i < end && isSign(s.charAt(i))) i++;
            start = i;
            i = skipDigits(s, i, end);
            if (i == start) return false;
        }
        // The type suffix of a Java literal, as in "1d".
        if (i < end && ((s.charAt(i) | 32) == 'f' || (s.charAt(i) | 32) == 'd')) i++;
        return i == end;
    }

    private static boolean isSign(char c) {
        return c == '+' || c == '-';
    }

    private static int skipDigits(String s, int from, int end) {
        int i = from;
        while (i < end && s.charAt(i) >= '0' && s.charAt(i) <= '9') i++;
        return i;
    }

    /**
     * The entries of a list variable, decoded and in Skript's
     * iteration order (verified against the real Skript 2.17.1):
     * text indices first — numeric texts by value, then the rest
     * alphabetically — then numeric indices in ascending order.
     */
    List<Map.Entry<Object, Object>> listEntries(Store store, String rawName) {
        String prefix = listBase(rawName) + "::";
        List<Map.Entry<Object, Object>> out = new ArrayList<>();
        for (String key : store.keysWithPrefix(prefix)) {
            String remainder = key.substring(prefix.length());
            // Multi-level variables (ext-varindex, probed against
            // the real Skript 2.17.1): {name::*} enumerates only
            // the DIRECT scalar children of the node — a deeper
            // entry ({name::a::b}) is invisible to the parent's
            // {*} until its own node also holds a scalar value,
            // and a child node with children but no scalar value
            // does not appear at all. Single-level lists (every
            // pre-existing program) have no "::" in the remainder,
            // so this filter is a no-op for them.
            if (remainder.contains("::")) continue;
            Object index = decodeIndex(remainder);
            out.add(new AbstractMap.SimpleEntry<>(index, store.get(key)));
        }
        out.sort((a, b) -> compareIndices(a.getKey(), b.getKey()));
        return out;
    }

    /**
     * Replace a whole list with a value (whole-list assignment and
     * plural-parameter binding): the old entries are cleared and
     * the new values land at indices 1..n in iteration order — a
     * scalar becomes a one-element list and no value just clears
     * (all verified against the real Skript 2.17.1, including for
     * list-valued function results, whose holes are renumbered).
     */
    void assignList(Store store, String rawName, Object value) {
        store.removePrefix(listBase(rawName) + "::");
        if (value == null) return;
        List<?> values = value instanceof List<?> l ? l : List.of(value);
        int i = 1;
        for (Object v : values) {
            if (v != null) store.set(listBase(rawName) + "::" + i, v);
            i++;
        }
    }

    private static int compareIndices(Object a, Object b) {
        boolean aNum = a instanceof Number;
        boolean bNum = b instanceof Number;
        if (aNum && bNum) {
            return Double.compare(((Number) a).doubleValue(), ((Number) b).doubleValue());
        }
        if (aNum) return 1; // numeric indices iterate after text indices
        if (bNum) return -1;
        String sa = (String) a;
        String sb = (String) b;
        Double na = parseNumberText(sa);
        Double nb = parseNumberText(sb);
        if (na != null && nb != null) return Double.compare(na, nb);
        if (na != null) return -1; // numeric texts before alphabetic ones
        if (nb != null) return 1;
        int c = sa.compareToIgnoreCase(sb);
        return c != 0 ? c : sa.compareTo(sb);
    }

    /** Sound names already warned about: a song plays the same name many times. */
    final Set<String> unknownSounds = new HashSet<>();

    /**
     * The material an item-ish value names, for setBlock and the
     * paint fills: a stack's type, a type name, or a block's type.
     * A type name resolving to no material logs one warning per
     * distinct name (see {@link MaterialWarnings}) and still
     * yields null, so the operation stays the documented no-op.
     * Non-text values (a missing value above all) never warn.
     */
    Material materialOf(Object value) {
        if (value instanceof ItemStack stack) return stack.getType();
        if (value instanceof String name) {
            Material material = resolveMaterial(name);
            if (material == null) materialWarnings.warnOnce(name);
            return material;
        }
        if (value instanceof Block block) return block.getType();
        return null;
    }

    /** toItemStack for what is given or built on: a name of no item is logged as by {@link #materialOf}. */
    ItemStack itemOf(Object value) {
        if (value instanceof String) materialOf(value);
        return Items.toItemStack(value);
    }
}
