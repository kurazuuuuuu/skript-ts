package net.krz.skriptts.addons;

import java.util.Map;
import java.util.function.BiConsumer;
import net.krz.skriptts.api.Extension;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * Named countdown timers: statements command the manager, the tick
 * and complete events carry the timer name as the "timerId" event
 * value. Event values are keyed per event, so one event's accessors
 * read nothing inside another event's body.
 */
final class TimersAddon extends Addon {

    private final JavaPlugin plugin;
    private Extension on;
    private Timers timers;

    TimersAddon(JavaPlugin plugin) {
        this.plugin = plugin;
    }

    @Override
    void register(Extension on) {
        this.on = on;
        on
                .statement("timerCreate", call -> {
                    Double seconds = call.number("seconds");
                    if (seconds != null) timers.create(String.valueOf(call.value("id")), seconds);
                })
                .statement("timerStop", call -> timers.stop(String.valueOf(call.value("id"))))
                .statement("timerPause", call -> timers.pause(String.valueOf(call.value("id"))))
                .statement("timerResume", call -> timers.resume(String.valueOf(call.value("id"))))
                .expression("timerId", call -> call.eventValue("timerId"))
                .expression("timerTimeLeft", call -> {
                    String name = call.text("name");
                    return name == null ? null : timers.timeLeft(name);
                })
                .condition("timerActive", call -> {
                    String name = call.text("name");
                    return name != null && timers.isActive(name);
                })
                .event("timerTick")
                .event("timerComplete");
    }

    @Override
    void start() {
        timers = new Timers(plugin, new Timers.Events() {
            @Override
            public void onTick(String id, double timeLeft) {
                fireTimerEvent("timerTick", id);
            }

            @Override
            public void onComplete(String id) {
                fireTimerEvent("timerComplete", id);
            }
        }, plugin.getLogger());
        timers.start();
    }

    /**
     * A reload replaces the program; timers created by the old
     * program would fire into handlers that may no longer exist, so
     * they are dropped.
     */
    @Override
    void programEnds() {
        timers.clearAll();
    }

    @Override
    void stop(BiConsumer<String, Runnable> steps) {
        steps.accept("Timers.shutdown", timers::shutdown);
    }

    /**
     * Timer callbacks arrive on the server main thread (the manager is
     * driven by the Bukkit scheduler), so unlike websocket events they
     * need no thread hop before running script bodies.
     */
    private void fireTimerEvent(String event, String id) {
        on.fire(event, null, Map.of("timerId", id), args -> true);
    }
}
