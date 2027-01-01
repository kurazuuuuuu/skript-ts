package net.krz.skriptts;

import org.bukkit.Location;
import org.bukkit.NamespacedKey;
import org.bukkit.entity.Display;
import org.bukkit.entity.Entity;
import org.bukkit.persistence.PersistentDataType;
import org.bukkit.util.Vector;

import java.util.HashMap;
import java.util.Map;

/**
 * The displays that belong to the body of one actor. They keep their
 * distance from it without riding it: a rider takes a seat, and its
 * translation would have to hold the distance. A display can be in another
 * chunk than the body, so each can go and come back without the other.
 */
final class ActorDisplays {
    /** On every display: the id of its actor. */
    static final NamespacedKey MARK = new NamespacedKey("skript-ts", "actor_display");
    /** Ticks a move takes on the screen, about as long as that of a mob. */
    private static final int GLIDE = 3;

    private static final class Part {
        final Vector offset;
        /** The last entity, which may be gone. */
        Entity entity;

        Part(Vector offset, Entity entity) {
            this.offset = offset;
            this.entity = entity;
        }

        /** The entity, or null when it is not in the world. */
        Entity there() {
            Entity now = ActorsFeature.current(entity);
            if (now != null) entity = now;
            return now;
        }
    }

    private final Map<String, Part> parts = new HashMap<>();

    void add(String actor, String name, Class<? extends Display> type, Entity body, Vector offset, boolean hidden) {
        Part old = parts.remove(name);
        if (old != null) remove(old);
        Location at = body.getLocation().add(offset);
        // Spawning it where no chunk is loaded would load one. So it starts at
        // the body, follow() takes it away, and restore() puts it there in time.
        if (!isLoaded(at)) at = body.getLocation();
        at.setPitch(0);
        Display display = at.getWorld().spawn(at, type, made -> {
            made.setPersistent(false);
            made.getPersistentDataContainer().set(MARK, PersistentDataType.STRING, actor);
            made.setTeleportDuration(GLIDE);
            made.setVisibleByDefault(!hidden);
        });
        parts.put(name, new Part(offset, display));
    }

    boolean isEmpty() {
        return parts.isEmpty();
    }

    boolean has(String name) {
        return parts.containsKey(name);
    }

    /** The display. While it is missing its last entity: restore() copies what is changed on that. */
    Entity get(String name) {
        Part part = parts.get(name);
        if (part == null) return null;
        part.there();
        return part.entity;
    }

    boolean owns(Entity entity) {
        return parts.values().stream().anyMatch(part -> part.entity.getUniqueId().equals(entity.getUniqueId()));
    }

    /** Move the displays to the body. Without one they go, until restore() finds it again. */
    void follow(Entity body) {
        for (Part part : parts.values()) {
            Entity display = part.there();
            if (display == null) continue;
            if (body == null) {
                display.remove();
                continue;
            }
            Location at = body.getLocation().add(part.offset);
            if (at.equals(display.getLocation().setRotation(at.getYaw(), at.getPitch()))) continue;
            if (isLoaded(at)) {
                display.teleport(at.setRotation(display.getYaw(), display.getPitch()));
            } else {
                display.remove();
            }
        }
    }

    /** Bring back what is missing beside a living body, as it was last, and see that nothing is saved. */
    void restore(Entity body) {
        for (Part part : parts.values()) {
            Entity display = part.there();
            if (display == null) {
                Location at = body.getLocation().add(part.offset);
                if (!isLoaded(at)) continue;
                Entity old = part.entity;
                display = old.copy(at.setRotation(old.getYaw(), old.getPitch()));
                old.remove(); // it may only be hidden, in a chunk that did not unload after all
                part.entity = display;
            }
            display.setPersistent(false);
        }
    }

    void clear() {
        for (Part part : parts.values()) remove(part);
        parts.clear();
    }

    /** Also from a chunk that is unloading, like a body. */
    private static void remove(Part part) {
        part.there();
        part.entity.remove();
    }

    private static boolean isLoaded(Location at) {
        return at.getWorld().isChunkLoaded(at.getBlockX() >> 4, at.getBlockZ() >> 4);
    }
}
