package net.krz.skriptts;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.logging.Handler;
import java.util.logging.LogRecord;
import java.util.logging.Logger;
import java.util.stream.Stream;
import net.kyori.adventure.text.Component;
import org.bukkit.entity.Player;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerQuitEvent;

/**
 * Unit checks for the hooks of Feature, run by engine/test.sh: a
 * feature that fails in one keeps neither the other features nor
 * the scripts' handlers from running, and the failure is logged.
 */
public final class FeatureHooksTest {
    private static int failures = 0;

    private static void check(boolean condition, String label) {
        if (condition) {
            System.out.println("ok - " + label);
        } else {
            failures++;
            System.out.println("FAIL - " + label);
        }
    }

    private static final List<String> calls = new ArrayList<>();
    private static final List<LogRecord> logged = new ArrayList<>();

    /** Fails in every hook, with an exception or an error. */
    private static final class BadFeature extends Feature {
        BadFeature(Engine engine) {
            super(engine);
        }

        @Override void register(Kinds on) { }
        @Override void playerJoins(Player player) { throw new IllegalStateException("join"); }
        @Override void playerQuits(Player player) { throw new NoClassDefFoundError("quit"); }
        @Override void programEnds() { throw new IllegalStateException("end"); }
    }

    /** Notes every hook, and the statement "note" of a script. */
    private static final class NotingFeature extends Feature {
        NotingFeature(Engine engine) {
            super(engine);
        }

        @Override
        void register(Kinds on) {
            on.statement("note", (stmt, ctx, cont) -> {
                calls.add("script");
                cont.run();
            });
        }

        @Override void playerJoins(Player player) { calls.add("joins"); }
        @Override void playerQuits(Player player) { calls.add("quits"); }
        @Override void programEnds() { calls.add("ends"); }
    }

    private static void checkSteps(Logger logger) {
        logged.clear();
        boolean[] ran = {false};
        check(!Engine.attempt(logger, "First.step", () -> { throw new NoClassDefFoundError("x"); })
                && Engine.attempt(logger, "Second.step", () -> ran[0] = true) && ran[0],
                "a step runs after one that failed");
        // `verify` looks for exactly this.
        check(logged.size() == 1 && logged.get(0).getMessage().equals("skript-ts: First.step failed"),
                "a failed step is logged");
    }

    private static void expect(Runnable action, List<String> expected, String hook) {
        calls.clear();
        logged.clear();
        action.run();
        check(calls.equals(expected), hook + " reaches everything after a failure: " + calls);
        // Sidebars.clearAll fails here, too: there is no server.
        check(logged.stream().anyMatch(record -> record.getMessage().contains("BadFeature." + hook)
                && record.getThrown() != null), hook + " logs the failure with its cause");
    }

    public static void main(String[] args) {
        Logger logger = Logger.getLogger("FeatureHooksTest");
        logger.setUseParentHandlers(false);
        logger.addHandler(new Handler() {
            @Override public void publish(LogRecord record) { logged.add(record); }
            @Override public void flush() { }
            @Override public void close() { }
        });
        // The real features stand between the failing one and the noting one.
        Engine engine = new Engine(null, logger, self -> Stream.of(
                Stream.<Feature>of(new BadFeature(self)),
                Stream.of(Features.all(self)),
                Stream.<Feature>of(new NotingFeature(self))).flatMap(part -> part).toArray(Feature[]::new));
        engine.setProgram(Stream.of("join", "quit").map(event -> Map.<String, Object>of(
                "kind", "event", "event", event, "body", List.of(Map.of("kind", "note")))).toList());
        Player player = (Player) Proxy.newProxyInstance(FeatureHooksTest.class.getClassLoader(),
                new Class<?>[] {Player.class}, (self, method, arguments) -> switch (method.getName()) {
                    case "getUniqueId" -> new UUID(0, 1);
                    case "hasPlayedBefore" -> true;
                    case "hashCode" -> 1;
                    case "equals" -> self == arguments[0];
                    default -> null;
                });
        PlayerEventsFeature events = (PlayerEventsFeature) engine.listeners().stream()
                .filter(PlayerEventsFeature.class::isInstance).findFirst().orElseThrow();

        expect(() -> events.onJoin(new PlayerJoinEvent(player, (Component) null)),
                List.of("joins", "script"), "playerJoins");
        expect(() -> events.onQuit(new PlayerQuitEvent(player, (Component) null,
                PlayerQuitEvent.QuitReason.DISCONNECTED)), List.of("quits", "script"), "playerQuits");
        List<String> failed = new ArrayList<>();
        expect(() -> failed.addAll(engine.programEnds()), List.of("ends"), "programEnds");
        check(failed.contains("BadFeature.programEnds") && !failed.contains("NotingFeature.programEnds"),
                "programEnds names the hooks that failed: " + failed);
        checkSteps(logger);

        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all feature hook checks passed");
    }
}
