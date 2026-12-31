package net.krz.skriptts;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.logging.Logger;
import java.util.stream.Stream;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.entity.Player;

/**
 * Unit checks for the area transitions, run by engine/test.sh: what
 * the behavior suite cannot set up, as its server has one world and
 * runs commands in ticks of their own.
 */
public final class AreasTest {
    private static int failures = 0;

    private static final List<String> heard = new ArrayList<>();
    private static final World here = world("here");
    private static final World there = world("there");
    /** Where the one player is. */
    private static Location at = new Location(here, 0, 0, 0);
    private static final Player player = player();
    /** Where a handler sends the player when they enter an area; null: nowhere. */
    private static Location sendTo;
    private static boolean online = true;
    /** Whether the next handler kicks the player. */
    private static boolean kicks;
    /** Whether the next handler fails. */
    private static boolean fails;

    /** The statement "note" of the handlers under test. */
    private static final class NotingFeature extends Feature {
        NotingFeature(Engine engine) {
            super(engine);
        }

        @Override
        void register(Kinds on) {
            on.statement("note", (stmt, ctx, cont) -> {
                heard.add(stmt.get("text") + " " + ctx.areaName
                        + (ctx.pastEventLocation == null ? " from nowhere" : ""));
                if (fails) {
                    fails = false;
                    throw new IllegalStateException("a handler that fails");
                }
                if (sendTo != null) at = sendTo;
                sendTo = null;
                if (kicks) {
                    kicks = false;
                    online = false;
                    ((AreasFeature) engine.listeners().get(0)).playerQuits(player);
                }
                cont.run();
            });
        }
    }

    private static World world(String name) {
        return (World) Proxy.newProxyInstance(AreasTest.class.getClassLoader(), new Class<?>[] {World.class},
                (self, method, args) -> switch (method.getName()) {
                    case "getName", "toString" -> name;
                    case "equals" -> self == args[0];
                    case "hashCode" -> name.hashCode();
                    default -> throw new UnsupportedOperationException(method.getName());
                });
    }

    private static Player player() {
        UUID id = UUID.randomUUID();
        return (Player) Proxy.newProxyInstance(AreasTest.class.getClassLoader(), new Class<?>[] {Player.class},
                (self, method, args) -> switch (method.getName()) {
                    case "getUniqueId" -> id;
                    case "isOnline" -> online;
                    case "getLocation" -> at.clone();
                    case "getWorld" -> at.getWorld();
                    case "getX" -> at.getX();
                    case "getY" -> at.getY();
                    case "getZ" -> at.getZ();
                    default -> throw new UnsupportedOperationException(method.getName());
                });
    }

    private static Engine.AreaDef area(String name, World world, int from, int to) {
        return new Engine.AreaDef(name, new Location(world, from, 0, from), new Location(world, to, 5, to));
    }

    private static Location spot(World world, double xz) {
        return new Location(world, xz, 1, xz);
    }

    public static void main(String[] args) {
        Engine engine = new Engine(null, Logger.getLogger("AreasTest"), self -> Stream.of(
                new AreasFeature(self), new NotingFeature(self)).toArray(Feature[]::new));
        engine.setProgram(Stream.of("areaEnter", "areaLeave").map(event -> Map.<String, Object>of(
                "kind", "event", "event", event,
                "body", List.of(Map.of("kind", "note", "text", event.substring(4))))).toList());
        AreasFeature areas = (AreasFeature) engine.listeners().get(0);
        List<Engine.AreaDef> program = List.of(
                area("town", here, 0, 9), area("town", here, 5, 20), area("shop", here, 5, 9),
                area("mine", there, 0, 9));
        List<Engine.AreaDef>[] loaded = new List[] {program};
        Runnable tick = () -> areas.lookAt(List.of(player), loaded[0]);

        at = spot(here, 1);
        expect("joining inside", tick, "Enter town from nowhere");
        expect("standing still", tick);
        at = spot(here, 7);
        expect("into a nested area", tick, "Enter shop");
        at = spot(here, 15);
        expect("between cuboids of one name", tick, "Leave shop");
        at = spot(there, 1);
        expect("into another world", tick, "Leave town", "Enter mine");
        at = spot(there, 50);
        at = spot(there, 1);
        expect("out and back within a tick", tick);
        at = spot(here, 1);
        sendTo = spot(there, 50);
        expect("a handler that sends the player away", tick, "Leave mine", "Enter town");
        expect("is seen in the next tick", tick, "Leave town");

        at = spot(here, 7);
        expect("back", tick, "Enter town", "Enter shop");
        loaded[0] = List.of(area("town", here, 0, 9), area("park", here, 5, 9));
        expect("a reload with other areas", tick, "Enter park");
        loaded[0] = List.of(area("town", here, 0, 3), area("park", here, 5, 9));
        expect("a reload with a smaller area", tick, "Leave town");
        expect("the same program", tick);

        loaded[0] = program;
        at = spot(there, 50);
        tick.run();
        at = spot(here, 7);
        kicks = true;
        expect("a handler that kicks the player", tick, "Enter town", "Leave town");
        expect("someone who is gone", tick);
        online = true;
        expect("joining again", tick, "Enter town from nowhere", "Enter shop from nowhere");
        at = spot(there, 1);
        kicks = true;
        expect("a kick on the way out", tick, "Leave town", "Leave shop");

        online = true;
        at = spot(here, 7);
        fails = true;
        expect("a handler that fails", tick, "Enter town from nowhere", "Enter shop from nowhere");
        fails = true;
        expect("a failure on quitting", () -> areas.playerQuits(player), "Leave town", "Leave shop");

        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all area checks passed");
    }

    private static void expect(String label, Runnable action, String... expected) {
        heard.clear();
        action.run();
        if (heard.equals(Arrays.asList(expected))) {
            System.out.println("ok - " + label);
        } else {
            failures++;
            System.out.println("FAIL - " + label + ": " + heard);
        }
    }
}
