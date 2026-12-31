package net.krz.skriptts;

import org.bukkit.Bukkit;
import org.bukkit.World;
import org.bukkit.entity.Entity;

import java.util.ArrayList;
import java.util.List;

import static net.krz.skriptts.Values.*;

/** Picking entities of one type: by tag, or out of a value. Shared by the features. */
final class Entities {

    private Entities() {
    }

    /** The entities of a type that carry a tag, in all loaded chunks. */
    static <T extends Entity> List<T> tagged(Class<T> type, Object tag) {
        List<T> found = new ArrayList<>();
        if (tag instanceof String) {
            for (World world : Bukkit.getWorlds()) {
                for (T entity : world.getEntitiesByClass(type)) {
                    if (entity.getScoreboardTags().contains(tag)) found.add(entity);
                }
            }
        }
        return found;
    }

    /** The entities of a type in a value or a list of values; everything else is dropped. */
    static <T extends Entity> List<T> only(Class<T> type, Object value) {
        List<Object> values = new ArrayList<>();
        spreadInto(values, value);
        return values.stream().filter(type::isInstance).map(type::cast).toList();
    }
}
