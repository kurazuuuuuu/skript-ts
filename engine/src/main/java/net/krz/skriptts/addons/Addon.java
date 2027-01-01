package net.krz.skriptts.addons;

import java.util.function.BiConsumer;
import net.krz.skriptts.api.Call;
import net.krz.skriptts.api.Extension;

/**
 * The Java half of one addon in src/addons. It is written like an
 * extension of another plugin: it sees the engine only through
 * net.krz.skriptts.api (and Json). Everything runs on the main thread.
 *
 * An addon is always registered, but it starts only when a script that
 * uses it is loaded, and then runs until the server stops.
 */
abstract class Addon {

    /** The version in the addon's index.ts: a script asks for this one or a later minor version. */
    String version() {
        return "1.0.0";
    }

    /** Declare the addon's constructs; their handlers do not run before {@link #start}. */
    abstract void register(Extension on);

    /** Set up what the handlers need. */
    void start() {
    }

    /** The scripts are about to be replaced. */
    void programEnds() {
    }

    /** Take the addon down, each part as a named step of its own: a later one runs also when an earlier one fails. */
    void stop(BiConsumer<String, Runnable> steps) {
    }

    /** The literal timeoutSeconds of a request when given, otherwise 15 seconds. */
    static double timeoutOf(Call call) {
        Double seconds = call.number("timeoutSeconds");
        return seconds != null ? seconds : 15.0;
    }
}
