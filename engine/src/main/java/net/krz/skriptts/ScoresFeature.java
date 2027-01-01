package net.krz.skriptts;

import com.destroystokyo.paper.event.server.ServerTickEndEvent;
import net.krz.skriptts.api.Call;
import net.krz.skriptts.api.Extension;
import org.bukkit.NamespacedKey;
import org.bukkit.Registry;
import org.bukkit.Sound;
import org.bukkit.SoundCategory;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Scores: music that the engine performs for single players. What is due
 * in a tick is up to the {@link ScoreDeck} of each; this class reads the
 * definitions and sends the notes.
 */
final class ScoresFeature extends Feature implements Listener {
    private static final String MUSIC = "music";
    /** Ticks between two of the packets that stop the game's own music: all of its tracks within some seconds. */
    private static final int HUSH_PERIOD = 4;

    private static final class Listening {
        final Player player;
        final ScoreDeck deck = new ScoreDeck();
        /** Counts the ticks with music of ours, for stopping that of the game. */
        int hushed;

        Listening(Player player) {
            this.player = player;
        }
    }

    private final Map<UUID, Listening> listeners = new HashMap<>();
    /**
     * By how much the notes of a player are multiplied, where a script set
     * it. Kept apart from {@link Listening}, which ends with the music:
     * this lasts until the player leaves.
     */
    private final Map<UUID, Double> volumes = new HashMap<>();
    /** Whose quit event is running now: the engine took their music away already, so a play there must not bring it back. */
    private final Set<UUID> quitting = new HashSet<>();
    private Map<String, ScoreDeck.Score> scores = Map.of();
    /** The registry's sounds by key; null for one that only a resource pack has. */
    private final Map<String, Sound> sounds = new HashMap<>();
    /** The background music of the game itself. */
    private List<String> gameMusic = List.of();
    private final Set<String> warned = new HashSet<>();
    private Extension builtins;

    ScoresFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
    }

    @Override
    void registerBuiltins(Extension on) {
        builtins = on;
        on.event("defineScore")
                .onScriptsLoaded(this::load)
                .statement("playScore", this::play)
                .statement("setScoreVolume", call -> {
                    Player player = call.player("player");
                    Double volume = call.number("volume");
                    if (player == null || !player.isOnline() || quitting.contains(player.getUniqueId())
                            || volume == null || volume.isNaN()) return;
                    volumes.put(player.getUniqueId(), Math.max(0, Math.min(1, volume)));
                })
                .statement("stopScore", call -> {
                    Player player = call.player("player");
                    Listening listening = player == null ? null : listeners.get(player.getUniqueId());
                    if (listening == null) return;
                    listening.deck.stop(call.text("id"), measures(call, "fadeOut"),
                            call.value("now") instanceof Boolean now && now);
                })
                .expression("scoreBar", call -> {
                    Player player = call.player("player");
                    Listening listening = player == null ? null : listeners.get(player.getUniqueId());
                    int bar = listening == null ? -1 : listening.deck.bar(call.text("id"));
                    return bar < 0 ? null : bar;
                });
    }

    private void play(Call call) {
        Player player = call.player("player");
        String id = call.text("id");
        ScoreDeck.Score score = scores.get(id);
        if (score == null) {
            // Once until the next load: a mistake in a handler would fill the log.
            if (warned.add(id)) logger.warning("skript-ts: no score '" + id + "' is defined");
            return;
        }
        if (player == null || !player.isOnline() || quitting.contains(player.getUniqueId())) return;
        listeners.computeIfAbsent(player.getUniqueId(), uuid -> new Listening(player)).deck.play(score,
                (int) measures(call, "from"), call.text("follow"), measures(call, "fadeIn"),
                (int) measures(call, "delay"));
    }

    /** A number of measures, 0 when it is left out, has no value or makes no sense. */
    private static double measures(Call call, String arg) {
        Double value = call.has(arg) ? call.number(arg) : null;
        return value == null || !(value > 0 && value < 1e6) ? 0 : value;
    }

    /** Read the definitions of the new program. Who is listening hears the new notes from the same place on. */
    private void load() {
        warned.clear();
        sounds.clear();
        Map<String, ScoreDeck.Score> loaded = new HashMap<>();
        for (Map<String, Object> args : builtins.handlerArgs("defineScore")) {
            ScoreDeck.Score score = read(args);
            if (loaded.putIfAbsent(score.id(), score) != null) {
                logger.warning("skript-ts: score '" + score.id() + "' is defined twice; the first definition wins");
            }
        }
        scores = loaded;
        for (Listening listening : listeners.values()) listening.deck.replaceScores(loaded::get);
        if (!loaded.isEmpty() && gameMusic.isEmpty()) {
            gameMusic = Registry.SOUNDS.stream().map(sound -> Registry.SOUNDS.getKey(sound))
                    .filter(key -> key != null && key.getKey().startsWith("music."))
                    .map(NamespacedKey::toString).sorted().toList();
        }
    }

    static ScoreDeck.Score read(Map<String, Object> args) {
        int barTicks = ((Number) args.get("barTicks")).intValue();
        int bars = ((Number) args.get("bars")).intValue();
        List<?> sounds = (List<?>) args.get("sounds");
        List<List<ScoreDeck.Note>> steps = new ArrayList<>();
        for (int i = 0; i < barTicks * bars; i++) steps.add(null);
        String notes = String.valueOf(args.get("notes"));
        for (String note : notes.isEmpty() ? new String[0] : notes.split(";")) {
            String[] parts = note.split(" ");
            String[] sound = String.valueOf(sounds.get(Integer.parseInt(parts[1]))).split(" ", 2);
            int tick = Integer.parseInt(parts[0]);
            if (steps.get(tick) == null) steps.set(tick, new ArrayList<>());
            steps.get(tick).add(new ScoreDeck.Note(Sounds.key(sound[1]), sound[0],
                    Double.parseDouble(parts[2]), Double.parseDouble(parts[3])));
        }
        return new ScoreDeck.Score(String.valueOf(args.get("id")), barTicks, bars,
                ((Number) args.get("intro")).intValue(), String.valueOf(args.get("category")),
                args.get("hushMusic") instanceof Boolean hush ? hush : MUSIC.equals(args.get("category")),
                steps.stream().map(step -> step == null ? null : step.toArray(ScoreDeck.Note[]::new))
                        .toArray(ScoreDeck.Note[][]::new));
    }

    /** At the end of the tick, so that what the scripts did in it already counts. */
    @EventHandler
    public void onTickEnd(ServerTickEndEvent event) {
        if (listeners.isEmpty()) return;
        listeners.values().removeIf(listening -> {
            for (ScoreDeck.Note note : listening.deck.tick()) send(listening.player, note);
            hush(listening);
            return listening.deck.isEmpty();
        });
    }

    private void send(Player player, ScoreDeck.Note note) {
        SoundCategory category = Sounds.category(note.category());
        if (category == null) return;
        Sound sound = sounds.computeIfAbsent(note.sound(), key -> Registry.SOUNDS.get(NamespacedKey.fromString(key)));
        double scaled = note.volume() * volumes.getOrDefault(player.getUniqueId(), 1.0);
        if (scaled < ScoreDeck.INAUDIBLE) return;
        float volume = (float) scaled;
        float pitch = (float) note.pitch();
        if (sound != null) player.playSound(player, sound, category, volume, pitch);
        else player.playSound(player, note.sound(), category, volume, pitch);
    }

    /**
     * The client starts the game's own background music by itself, every
     * ten to twenty minutes, and the server cannot forbid it. So while a
     * score that hushes it plays, stop the game's tracks by name: all
     * at the beginning, then one after the other.
     */
    private void hush(Listening listening) {
        if (gameMusic.isEmpty() || !listening.deck.hushes()) {
            // The next score that hushes begins with all of them again.
            listening.hushed = 0;
            return;
        }
        int turn = listening.hushed++;
        if (turn == 0) {
            for (String music : gameMusic) listening.player.stopSound(music, SoundCategory.MUSIC);
        } else if (turn % HUSH_PERIOD == 0) {
            listening.player.stopSound(gameMusic.get(turn / HUSH_PERIOD % gameMusic.size()), SoundCategory.MUSIC);
        }
    }

    @Override
    void playerJoins(Player player) {
        quitting.remove(player.getUniqueId());
    }

    @Override
    void playerQuits(Player player) {
        listeners.remove(player.getUniqueId());
        volumes.remove(player.getUniqueId());
        quitting.add(player.getUniqueId());
    }
}
