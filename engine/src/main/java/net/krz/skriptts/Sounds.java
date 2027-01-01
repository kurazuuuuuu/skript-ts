package net.krz.skriptts;

import java.util.Locale;
import org.bukkit.SoundCategory;

/** The names of sounds and categories as scripts write them. */
final class Sounds {
    private Sounds() {
    }

    /** The full key of a sound name: lower case, "minecraft:" when it has no namespace. */
    static String key(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.contains(":") ? lower : "minecraft:" + lower;
    }

    /** The category of a name as the builders write it, or null for any other text. */
    static SoundCategory category(String name) {
        return switch (name) {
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
}
