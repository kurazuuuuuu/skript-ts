package net.krz.skriptts;

import com.destroystokyo.paper.entity.ai.Goal;
import com.destroystokyo.paper.entity.ai.MobGoals;
import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.logging.Logger;
import java.util.stream.Stream;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Server;
import org.bukkit.World;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Mob;

/**
 * Unit checks for mobs and targets in different worlds, run by
 * engine/test.sh: the server of the behavior suite has one world.
 * Paper throws when a mob looks into another world and removes the mob
 * for it, so {@code Mob.lookAt} must never be reached then.
 */
public final class MobControlTest {
    private static int failures = 0;

    private static final World here = world("here");
    private static final World there = world("there");
    private static boolean thereIsLoaded = true;

    private static Location mobAt = new Location(here, 0, 0, 0);
    private static Location targetAt = new Location(here, 3, 0, 4);
    /** How often the mob was told to look, and the goal it was given. */
    private static int looks = 0;
    private static Goal<Mob> goal;

    /** The expression "given": a value of the test. */
    private static final class GivenFeature extends Feature {
        GivenFeature(Engine engine) {
            super(engine);
        }

        @Override
        void register(Kinds on) {
            on.expression("given", (expr, ctx) -> expr.get("value"));
        }
    }

    private interface Answer {
        Object to(String method, Object[] args);
    }

    /** An object that answers only what the test expects to be asked. */
    @SuppressWarnings("unchecked")
    private static <T> T fake(Class<T> type, Answer answer) {
        return (T) Proxy.newProxyInstance(MobControlTest.class.getClassLoader(), new Class<?>[] {type},
                (self, method, args) -> switch (method.getName()) {
                    case "equals" -> self == args[0];
                    case "hashCode" -> System.identityHashCode(self);
                    case "toString" -> type.getSimpleName();
                    default -> answer.to(method.getName(), args);
                });
    }

    private static Object unexpected(String method) {
        throw new UnsupportedOperationException(method);
    }

    private static World world(String name) {
        UUID id = UUID.nameUUIDFromBytes(name.getBytes());
        return fake(World.class, (method, args) -> switch (method) {
            case "getName" -> name;
            case "getUID" -> id;
            default -> unexpected(method);
        });
    }

    private static final Entity target = fake(Entity.class, (method, args) -> switch (method) {
        case "getLocation" -> targetAt.clone();
        case "getWorld" -> targetAt.getWorld();
        default -> unexpected(method);
    });

    private static final Mob mob = fake(Mob.class, (method, args) -> switch (method) {
        case "getLocation" -> mobAt.clone();
        case "getWorld" -> mobAt.getWorld();
        case "lookAt" -> {
            looks++;
            yield null;
        }
        default -> unexpected(method);
    });

    @SuppressWarnings("unchecked")
    private static final MobGoals goals = fake(MobGoals.class, (method, args) -> switch (method) {
        case "getGoal" -> goal;
        case "addGoal" -> {
            goal = (Goal<Mob>) args[2];
            yield null;
        }
        default -> unexpected(method);
    });

    private static Map<String, Object> given(Object value) {
        return Map.of("kind", "given", "value", value);
    }

    private static void lookAt(Engine engine, Object at) {
        engine.execRange(List.of(Map.of("kind", "lookAt", "target", given(mob), "at", given(at))),
                0, new Engine.Ctx(), () -> { });
    }

    /** Whether the mob still looks: one tick of the goal, as the server runs it. */
    private static boolean looksNow() {
        int before = looks;
        if (goal != null && goal.shouldStayActive()) goal.tick();
        return looks > before;
    }

    public static void main(String[] args) throws ReflectiveOperationException {
        // Bukkit.setServer also wants the build information of a real server.
        Field server = Bukkit.class.getDeclaredField("server");
        server.setAccessible(true);
        server.set(null, fake(Server.class, (method, arguments) -> switch (method) {
            case "getMobGoals" -> goals;
            case "getWorld" -> {
                if (arguments[0].equals(here.getUID())) yield here;
                yield thereIsLoaded && arguments[0].equals(there.getUID()) ? there : null;
            }
            default -> unexpected(method);
        }));
        Engine engine = new Engine(null, Logger.getLogger("MobControlTest"), self -> Stream.of(
                new MobControlFeature(self), new GivenFeature(self)).toArray(Feature[]::new));

        targetAt = new Location(there, 3, 0, 4);
        lookAt(engine, target);
        lookAt(engine, targetAt);
        check("no look into another world", goal, null);
        thereIsLoaded = false;
        lookAt(engine, targetAt);
        check("nor into an unloaded one", goal, null);
        thereIsLoaded = true;

        targetAt = new Location(here, 3, 0, 4);
        lookAt(engine, target);
        check("a look at an entity", looksNow(), true);
        lookAt(engine, new Location(there, 0, 0, 0));
        check("goes on after a call for another world", looksNow(), true);
        targetAt = new Location(there, 3, 0, 4);
        check("and ends when the entity changes worlds", looksNow(), false);
        targetAt = new Location(here, 3, 0, 4);
        check("also when it comes back", looksNow(), false);
        lookAt(engine, target);
        check("until the next call", looksNow(), true);
        targetAt = new Location(there, 3, 0, 4);
        goal.tick();
        check("a tick without the question before it", looks, 3);

        mobAt = new Location(there, 0, 0, 0);
        lookAt(engine, new Location(there, 5, 0, 5));
        check("a look at a place", looksNow(), true);
        mobAt = new Location(here, 0, 0, 0);
        check("ends when the mob changes worlds", looksNow(), false);

        lookAt(engine, new Location(here, 5, 0, 5));
        int ticks = 0;
        while (looksNow()) ticks++;
        check("a look takes 50 ticks of the goal, five seconds", ticks, 50);

        targetAt = new Location(here, 3, 0, 4);
        check("a distance", distance(engine), 5.0);
        targetAt = new Location(there, 3, 0, 4);
        check("no distance between worlds", distance(engine), null);

        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all mob control checks passed");
    }

    private static Object distance(Engine engine) {
        Map<String, Object> expr =
                Map.of("kind", "distanceBetween", "left", given(mob), "right", given(target));
        return engine.kinds.expressions.get("distanceBetween").eval(expr, new Engine.Ctx());
    }

    private static void check(String label, Object got, Object want) {
        if (Objects.equals(got, want)) {
            System.out.println("ok - " + label);
        } else {
            failures++;
            System.out.println("FAIL - " + label + ": got " + got + ", want " + want);
        }
    }
}
