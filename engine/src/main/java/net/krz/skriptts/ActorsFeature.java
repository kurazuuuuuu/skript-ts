package net.krz.skriptts;

import com.destroystokyo.paper.entity.ai.VanillaGoal;
import com.destroystokyo.paper.event.entity.EntityPathfindEvent;
import com.destroystokyo.paper.event.server.ServerTickEndEvent;
import com.destroystokyo.paper.profile.ProfileProperty;
import io.papermc.paper.datacomponent.item.ResolvableProfile;
import net.krz.skriptts.api.Extension;
import net.kyori.adventure.util.TriState;
import org.bukkit.Bukkit;
import org.bukkit.GameMode;
import org.bukkit.Location;
import org.bukkit.NamespacedKey;
import org.bukkit.World;
import org.bukkit.entity.BlockDisplay;
import org.bukkit.entity.CopperGolem;
import org.bukkit.entity.Entity;
import org.bukkit.entity.EntityType;
import org.bukkit.entity.ItemDisplay;
import org.bukkit.entity.LivingEntity;
import org.bukkit.entity.Mannequin;
import org.bukkit.entity.Mob;
import org.bukkit.entity.Parrot;
import org.bukkit.entity.Player;
import org.bukkit.entity.Silverfish;
import org.bukkit.entity.TextDisplay;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityChangeBlockEvent;
import org.bukkit.event.entity.EntityEnterBlockEvent;
import org.bukkit.event.entity.EntityTargetEvent;
import org.bukkit.event.entity.EntityTransformEvent;
import org.bukkit.event.entity.VillagerCareerChangeEvent;
import org.bukkit.event.player.PlayerBucketEntityEvent;
import org.bukkit.event.world.EntitiesLoadEvent;
import org.bukkit.persistence.PersistentDataType;
import org.bukkit.util.Vector;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.logging.Level;

/**
 * Actors: entities that belong to the program instead of the world. The
 * engine keeps at most one body per id. It is never saved, so nothing of
 * it is left when its chunk unloads or the server stops, however that
 * happens.
 */
final class ActorsFeature extends Feature implements Listener {
    /** On every body: the id of its actor. */
    private static final NamespacedKey MARK = new NamespacedKey("skript-ts", "actor");
    /** Ticks between two looks after the actors. */
    private static final long PERIOD = 10;
    /** Looks at an empty home before the actor returns: more than a second, so that a dying body is gone. */
    private static final int PAUSE = 3;
    /** Ticks between two turns to the players, and how near they must be, in blocks. */
    private static final int TURN = 2;
    private static final double SIGHT = 8;

    private static final class Actor {
        final String id;
        final EntityType type;
        final Map<String, Object> args;
        /** Its last entity, which may be gone. */
        Entity body;
        final ActorDisplays displays = new ActorDisplays();
        /** Whether the body has turned to a player, how it stood before, and how it was turned last. */
        Location place;
        boolean turned;
        Location facing;
        /** Taken away by the program: not brought back home. */
        boolean dismissed;
        /** Looks left before it returns home. */
        int pause;
        /** The last attempt to spawn it failed, and the log says so. */
        boolean refused;
        /** Its spawn handler is running. */
        boolean appearing;
        /** Calm actors: where moveTo() last sent the body, until it is there. */
        Location way;

        Actor(String id, EntityType type, Map<String, Object> args) {
            this.id = id;
            this.type = type;
            this.args = args;
        }
    }

    private final Map<String, Actor> actors = new HashMap<>();
    private final Set<String> warned = new HashSet<>();
    private Extension builtins;
    private boolean looking;

    ActorsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
    }

    @Override
    void registerBuiltins(Extension on) {
        builtins = on;
        on.event("defineActor")
                .onScriptsLoaded(this::load)
                .statement("summonActor", call -> {
                    Actor actor = known(call.text("id"));
                    if (actor == null) return;
                    Location at = call.has("at") ? call.location("at") : null;
                    // A worldless place has no value here either:
                    // summoning into it would only un-dismiss the
                    // actor with nowhere to appear.
                    if (call.has("at") && (at == null || at.getWorld() == null)) {
                        warnOnce("actor '" + actor.id + "' was not summoned: the place has no value");
                    } else {
                        summon(actor, at);
                    }
                })
                .statement("removeActor", call -> {
                    Actor actor = known(call.text("id"));
                    if (actor == null) return;
                    actor.dismissed = true;
                    takeAway(actor);
                })
                .statement("attachActorDisplay", call -> {
                    // The start of the spawn handler; defineActor() puts it there.
                    Actor actor = known(call.text("id"));
                    Entity body = actor == null ? null : body(actor);
                    if (body == null) return;
                    actor.displays.add(actor.id, call.text("display"), switch (call.text("type")) {
                        case "text" -> TextDisplay.class;
                        case "block" -> BlockDisplay.class;
                        default -> ItemDisplay.class;
                    }, body, new Vector(call.number("x"), call.number("y"), call.number("z")), call.bool("hidden"));
                })
                .expression("actorDisplay", call -> display(call.text("id"), call.text("display")))
                .expression("actor", call -> {
                    Actor actor = actors.get(call.text("id"));
                    return actor == null ? null : body(actor);
                })
                .condition("isActor", call -> {
                    Entity entity = call.entity("entity");
                    String id = call.text("id");
                    return entity != null && id != null && id.equals(mark(entity));
                });
    }

    private Actor known(String id) {
        Actor actor = actors.get(id);
        if (actor == null) warnOnce("no actor '" + id + "' is defined");
        return actor;
    }

    /** One display of an actor, or null while the actor has no body. */
    private Entity display(String id, String name) {
        Actor actor = known(id);
        if (actor == null || body(actor) == null) return null;
        if (!actor.displays.has(name)) warnOnce("actor '" + id + "' has no display '" + name + "'");
        return actor.displays.get(name);
    }

    /** Once until the next load: a mistake in a handler would fill the log. */
    private void warnOnce(String message) {
        if (warned.add(message)) logger.warning("skript-ts: " + message);
    }

    private static String mark(Entity entity) {
        return entity.getPersistentDataContainer().get(MARK, PersistentDataType.STRING);
    }

    /** The actor's entity, or null when it has none that is alive and in the world. */
    private static Entity body(Actor actor) {
        Entity body = actor.body == null ? null : current(actor.body);
        if (body != null) actor.body = body;
        return body;
    }

    /** What an entity is now, or null when it is not in the world. */
    static Entity current(Entity entity) {
        if (isThere(entity)) return entity;
        // The same entity can become another object, in another world for example.
        Entity same = Bukkit.getEntity(entity.getUniqueId());
        return same != null && isThere(same) ? same : null;
    }

    /** An entity stays valid when its whole world is unloaded. */
    private static boolean isThere(Entity entity) {
        return entity.isValid() && Bukkit.getWorld(entity.getWorld().getUID()) == entity.getWorld();
    }

    /**
     * Remove the actor's entity, also from a chunk that is unloading: its
     * entities are hidden then, but not gone yet.
     */
    private static void takeAway(Actor actor) {
        body(actor);
        if (actor.body != null) actor.body.remove();
        actor.body = null;
        actor.displays.clear();
    }

    @Override
    void programEnds() {
        for (Actor actor : actors.values()) takeAway(actor);
        actors.clear();
        warned.clear();
    }

    /** Read the definitions of the new program. The actors with a home appear on the next tick. */
    private void load() {
        Set<String> ids = new HashSet<>();
        for (Map<String, Object> args : builtins.handlerArgs("defineActor")) {
            String id = String.valueOf(args.get("id"));
            EntityType type = typeOf(String.valueOf(args.get("type")));
            if (!ids.add(id)) {
                logger.warning("skript-ts: actor '" + id + "' is defined twice; the first definition wins");
            } else if (type == null) {
                logger.warning("skript-ts: actor '" + id + "' ignored: '" + args.get("type") + "' cannot be spawned");
            } else {
                actors.put(id, new Actor(id, type, args));
                if (args.get("world") instanceof String world && Bukkit.getWorld(world) == null) {
                    logger.warning("skript-ts: actor '" + id + "' waits for its world '" + world + "', which is not loaded");
                }
            }
        }
        for (World world : Bukkit.getWorlds()) removeStrays(world.getEntities());
        engine.delayHost.runLater(1, this::look); // the commands of the program are not there yet
        if (!looking) {
            looking = true;
            keepLooking();
        }
    }

    private static EntityType typeOf(String name) {
        try {
            EntityType type = EntityType.valueOf(name.toUpperCase(Locale.ROOT).replace(' ', '_'));
            return type.isSpawnable() ? type : null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private void keepLooking() {
        engine.delayHost.runLater(PERIOD, () -> {
            keepLooking();
            look();
        });
    }

    /** Bring back every actor that is missing from its home, and see that none is saved. */
    private void look() {
        for (Actor actor : List.copyOf(actors.values())) {
            if (actors.get(actor.id) != actor) continue; // a spawn handler reloaded the scripts
            Entity body = body(actor);
            if (body != null) {
                keepOut(body);
                if (isCalm(actor) && body instanceof Mob mob) {
                    CalmMobs.keep(mob);
                    if (!mob.getPathfinder().hasPath()) actor.way = null;
                }
                actor.displays.restore(body);
            }
            Location home = home(actor);
            if (home == null || actor.dismissed) continue;
            if (body != null) {
                actor.pause = PAUSE;
            } else if (!home.getWorld().isChunkLoaded(home.getBlockX() >> 4, home.getBlockZ() >> 4)) {
                actor.pause = 0;
            } else if (--actor.pause < 0) {
                actor.pause = PAUSE;
                appear(actor, home);
            }
        }
    }

    /** Keep a body out of the saved data, whatever the program or a new world did to it. */
    private static void keepOut(Entity body) {
        body.setPersistent(false);
        // On a shoulder a tame parrot is part of the player, and no event tells.
        // It waits five seconds before it goes there, so the next look is in time.
        if (body instanceof Parrot parrot) {
            Bukkit.getMobGoals().removeGoal(parrot, VanillaGoal.PARROT_LAND_ON_OWNERS_SHOULDER);
        }
    }

    /** The place of the definition, or null when it has none or its world is not there. */
    private static Location home(Actor actor) {
        if (!(actor.args.get("x") instanceof Number x)) return null;
        World world = actor.args.get("world") instanceof String name ? Bukkit.getWorld(name) : Bukkit.getWorlds().get(0);
        return world == null ? null : new Location(world, x.doubleValue(), number(actor, "y"), number(actor, "z"),
                (float) number(actor, "yaw"), (float) number(actor, "pitch"));
    }

    private static boolean isCalm(Actor actor) {
        return Boolean.TRUE.equals(actor.args.get("calm"));
    }

    /** The calm actor that an entity belongs to, or null. */
    private Actor calmActor(Entity entity) {
        String id = mark(entity);
        Actor actor = id == null ? null : actors.get(id);
        return actor != null && isCalm(actor) ? actor : null;
    }

    private static double number(Actor actor, String arg) {
        return actor.args.get(arg) instanceof Number n ? n.doubleValue() : 0;
    }

    private void summon(Actor actor, Location at) {
        if (actor.appearing) {
            warnOnce("actor '" + actor.id + "' cannot be summoned by its own spawn handler");
            return;
        }
        if (at == null && !(actor.args.get("x") instanceof Number)) {
            warnOnce("actor '" + actor.id + "' has no home; summon it at a location");
            return;
        }
        actor.dismissed = false;
        Location place = at != null ? at : home(actor);
        if (place != null) {
            appear(actor, place);
        } else {
            takeAway(actor); // look() brings it back once the world is there
        }
    }

    private void appear(Actor actor, Location at) {
        if (at.getWorld() == null) return;
        takeAway(actor);
        Entity entity;
        try {
            at.getChunk(); // loads it: a body in an unloaded chunk would not be there
            // Without the random equipment, age and riders of a natural spawn.
            entity = at.getWorld().spawn(at, actor.type.getEntityClass(), false, body -> prepare(actor, body));
        } catch (IllegalArgumentException e) {
            entity = null; // a type that needs more than a place
        }
        if (entity == null || !entity.isValid()) {
            if (entity != null) entity.remove();
            if (!actor.refused) {
                logger.warning("skript-ts: actor '" + actor.id + "' could not appear; the server or a plugin refused it");
            }
            actor.refused = true;
            return;
        }
        actor.refused = false;
        actor.body = entity;
        actor.turned = false;
        actor.way = null;
        actor.appearing = true;
        try {
            // Of two definitions with this id only the first counts.
            boolean[] ran = {false};
            builtins.fire("defineActor", null, Map.of(), args -> {
                boolean first = !ran[0] && actor.id.equals(args.get("id"));
                ran[0] |= first;
                return first;
            });
        } catch (RuntimeException e) {
            // The other actors, and the looks after them, go on.
            logger.log(Level.SEVERE, "skript-ts: the spawn handler of actor '" + actor.id + "' failed", e);
        } finally {
            entity.setPersistent(false);
            if (isCalm(actor) && entity instanceof Mob mob) CalmMobs.keep(mob);
            actor.appearing = false;
        }
    }

    private static void prepare(Actor actor, Entity body) {
        body.setPersistent(false);
        body.getPersistentDataContainer().set(MARK, PersistentDataType.STRING, actor.id);
        body.setInvulnerable(Boolean.TRUE.equals(actor.args.get("invulnerable")));
        if (body instanceof LivingEntity living) living.setRemoveWhenFarAway(false);
        if (body instanceof Mob mob) {
            mob.setDespawnInPeacefulOverride(TriState.FALSE);
            if (isCalm(actor)) CalmMobs.begin(mob);
        }
        if (body instanceof Mannequin mannequin) {
            mannequin.setDescription(null); // "NPC", below the name
            mannequin.setImmovable(actor.args.get("x") instanceof Number);
            ResolvableProfile.Builder profile = ResolvableProfile.resolvableProfile();
            if (actor.args.get("skin") instanceof String name) {
                mannequin.setProfile(profile.name(name).build());
            } else if (actor.args.get("texture") instanceof String texture) {
                mannequin.setProfile(profile.addProperty(new ProfileProperty("textures", texture,
                        actor.args.get("signature") instanceof String signature ? signature : null)).build());
            }
        }
    }

    @EventHandler
    public void onTickEnd(ServerTickEndEvent event) {
        boolean turning = event.getTickNumber() % TURN == 0;
        for (Actor actor : actors.values()) {
            if (!actor.displays.isEmpty()) actor.displays.follow(body(actor));
            if (turning && Boolean.TRUE.equals(actor.args.get("lookAtPlayers")) && body(actor) != null) turn(actor);
        }
    }

    /** Turn to the nearest player, or back when nobody is near any more. */
    private static void turn(Actor actor) {
        Entity body = actor.body;
        Player nearest = null;
        double distance = SIGHT * SIGHT;
        for (Player player : body.getWorld().getPlayers()) {
            if (player.getGameMode() == GameMode.SPECTATOR || player.isDead()) continue;
            double d = player.getLocation().distanceSquared(body.getLocation());
            if (d > distance) continue;
            nearest = player;
            distance = d;
        }
        if (nearest == null && !actor.turned) return;
        // Not at the spawn: a script may have turned the body since, also away from the player.
        Location now = body.getLocation();
        if (!actor.turned || now.getYaw() != actor.facing.getYaw() || now.getPitch() != actor.facing.getPitch()) {
            actor.place = now;
        }
        actor.facing = now;
        actor.turned = nearest != null;
        if (body instanceof Mob mob && mob.hasAI()) {
            // It turns its own head, and looks elsewhere by itself later.
            if (nearest != null) LookGoal.give(mob, nearest, null);
            return;
        }
        Location to = actor.place;
        if (nearest != null) {
            Location eyes = body instanceof LivingEntity living ? living.getEyeLocation() : body.getLocation();
            to = eyes.setDirection(nearest.getEyeLocation().subtract(eyes).toVector());
        }
        body.setRotation(to.getYaw(), to.getPitch());
        actor.facing = body.getLocation();
    }

    /** A copy of a body, or of one of its displays, that got into the world by other means, such as a structure block. */
    private void removeStrays(List<Entity> entities) {
        for (Entity entity : entities) {
            String owner = entity.getPersistentDataContainer().get(ActorDisplays.MARK, PersistentDataType.STRING);
            if (owner != null && !(actors.get(owner) instanceof Actor a && a.displays.owns(entity))) entity.remove();
            String id = mark(entity);
            if (id == null) continue;
            Actor actor = actors.get(id);
            if (actor == null || actor.body == null || !entity.getUniqueId().equals(actor.body.getUniqueId())) {
                entity.remove();
            }
        }
    }

    @EventHandler
    public void onEntitiesLoad(EntitiesLoadEvent event) {
        removeStrays(event.getEntities());
    }

    /** The bucket would hold a copy without the mark. */
    @EventHandler
    public void onBucket(PlayerBucketEntityEvent event) {
        if (mark(event.getEntity()) != null) event.setCancelled(true);
    }

    /** A bee in its hive is saved with the block. */
    @EventHandler
    public void onEnterBlock(EntityEnterBlockEvent event) {
        if (mark(event.getEntity()) != null) event.setCancelled(true);
    }

    /** Two mobs become a block themselves. A silverfish that calls others out of stone does not. */
    @EventHandler
    public void onChangeBlock(EntityChangeBlockEvent event) {
        Entity entity = event.getEntity();
        boolean statue = entity instanceof CopperGolem;
        boolean infested = entity instanceof Silverfish && event.getTo().name().startsWith("INFESTED_");
        if ((statue || infested) && mark(entity) != null) event.setCancelled(true);
    }

    /** A calm actor goes where moveTo() sends it, also when a block in its way changes, and nowhere else. */
    @EventHandler
    public void onPathfind(EntityPathfindEvent event) {
        Actor actor = calmActor(event.getEntity());
        if (actor == null) return;
        if (CalmMobs.isTold()) {
            actor.way = event.getLoc();
        } else if (!event.getLoc().equals(actor.way)) {
            event.setCancelled(true);
        }
    }

    /** Whoever hits a piglin becomes its target, for example. setTargetOf() does not come by here. */
    @EventHandler
    public void onTarget(EntityTargetEvent event) {
        if (event.getTarget() != null && calmActor(event.getEntity()) != null) event.setCancelled(true);
    }

    /** A villager without a workplace would lose the profession that the program gave it. */
    @EventHandler
    public void onCareer(VillagerCareerChangeEvent event) {
        if (calmActor(event.getEntity()) != null) event.setCancelled(true);
    }

    /** A new entity would take the body's place, saved and without its mark. */
    @EventHandler
    public void onTransform(EntityTransformEvent event) {
        if (mark(event.getEntity()) != null) event.setCancelled(true);
    }
}
