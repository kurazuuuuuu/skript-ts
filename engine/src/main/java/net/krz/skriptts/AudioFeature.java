package net.krz.skriptts;

import net.krz.skriptts.Engine.Ctx;
import org.bukkit.Location;
import org.bukkit.NamespacedKey;
import org.bukkit.Registry;
import org.bukkit.Sound;
import org.bukkit.SoundCategory;
import org.bukkit.World;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static net.krz.skriptts.Values.*;

/** Audio: the handlers of its node kinds, and what only they use. */
final class AudioFeature extends Feature {
    AudioFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("playSound", (stmt, ctx, cont) -> {
            playSound(stmt, ctx);
            cont.run();
        });
        on.statement("stopSound", (stmt, ctx, cont) -> {
            SoundCategory category = soundCategory(stmt);
            String name = stmt.get("name") == null ? null : soundKey(str(stmt.get("name")));
            for (Player listener : playersOf(evalExpr(node(stmt.get("target")), ctx))) {
                if (name != null) {
                    // Without a category the original stops
                    // master sounds only (probed on the wire).
                    listener.stopSound(name, category == null ? SoundCategory.MASTER : category);
                } else if (category != null) {
                    listener.stopSound(category);
                } else {
                    listener.stopAllSounds();
                }
            }
            cont.run();
        });
    }

    /**
     * `play sound "<name>" [in <c> category] [with volume <v>]
     * [with pitch <p>] at <at> [to <players>]`. Probed on the
     * wire against the original: an entity gets a sound that
     * follows it (not one at its position), a name outside the
     * registry is sent as it is (resource packs add sounds),
     * volume and pitch are passed on unclamped and count as 1
     * without a value, and a missing place or listener plays
     * nothing.
     */
    private void playSound(Map<String, Object> stmt, Ctx ctx) {
        Object at = evalExpr(node(stmt.get("at")), ctx);
        Entity source = at instanceof Entity e ? e : null;
        Location loc = asLocation(at);
        if (loc == null || loc.getWorld() == null) return;
        String key = soundKey(str(stmt.get("name")));
        NamespacedKey id = NamespacedKey.fromString(key);
        if (id == null) return; // not a resource key: the builder rejects it
        Sound sound = Registry.SOUNDS.get(id);
        if (sound == null && key.startsWith("minecraft:") && engine.unknownSounds.add(key)) {
            logger.warning("skript-ts: unknown sound '" + stmt.get("name")
                    + "' (it plays only if a resource pack has it)");
        }
        SoundCategory given = soundCategory(stmt);
        SoundCategory category = given == null ? SoundCategory.MASTER : given;
        float volume = soundNumber(stmt.get("volume"), ctx);
        float pitch = soundNumber(stmt.get("pitch"), ctx);
        if (stmt.get("to") == null) {
            World world = loc.getWorld();
            if (source != null && sound != null) world.playSound(source, sound, category, volume, pitch);
            else if (source != null) world.playSound(source, key, category, volume, pitch);
            else if (sound != null) world.playSound(loc, sound, category, volume, pitch);
            else world.playSound(loc, key, category, volume, pitch);
            return;
        }
        for (Player listener : playersOf(evalExpr(node(stmt.get("to")), ctx))) {
            if (source != null && sound != null) listener.playSound(source, sound, category, volume, pitch);
            else if (source != null) listener.playSound(source, key, category, volume, pitch);
            else if (sound != null) listener.playSound(loc, sound, category, volume, pitch);
            else listener.playSound(loc, key, category, volume, pitch);
        }
    }

    /** A volume or pitch slot; 1 when absent or without a number value. */
    private float soundNumber(Object slot, Ctx ctx) {
        return slot != null && evalExpr(node(slot), ctx) instanceof Number n ? n.floatValue() : 1.0f;
    }

    /** The full key of a sound name: lower case, "minecraft:" when it has no namespace. */
    private static String soundKey(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.contains(":") ? lower : "minecraft:" + lower;
    }

    /** The category a sound statement names, or null when it names none. */
    private static SoundCategory soundCategory(Map<String, Object> stmt) {
        return switch (String.valueOf(stmt.get("category"))) {
            case "master" -> SoundCategory.MASTER;
            case "music" -> SoundCategory.MUSIC;
            case "record" -> SoundCategory.RECORDS;
            case "weather" -> SoundCategory.WEATHER;
            case "block" -> SoundCategory.BLOCKS;
            case "hostile" -> SoundCategory.HOSTILE;
            case "neutral" -> SoundCategory.NEUTRAL;
            case "player" -> SoundCategory.PLAYERS;
            case "ambient" -> SoundCategory.AMBIENT;
            case "voice" -> SoundCategory.VOICE;
            default -> null;
        };
    }

    /** The players a value holds: one player, or every player in a list. */
    private static List<Player> playersOf(Object value) {
        List<Player> players = new ArrayList<>();
        if (value instanceof Player p) players.add(p);
        if (value instanceof List<?> values) {
            for (Object v : values) if (v instanceof Player p) players.add(p);
        }
        return players;
    }
}
