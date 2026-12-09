package net.krz.skriptts.api;

import java.util.List;
import java.util.Map;
import java.util.function.Predicate;
import org.bukkit.entity.Player;

/**
 * The handlers of one extension namespace. Every method runs on the
 * server main thread.
 */
public interface Extension {

    String namespace();

    String version();

    /** Handle the statement {@code <namespace>:<name>}. */
    Extension statement(String name, StatementHandler handler);

    /** Handle the expression {@code <namespace>:<name>}. */
    Extension expression(String name, ExpressionHandler handler);

    /** Handle the condition {@code <namespace>:<name>}. */
    Extension condition(String name, ConditionHandler handler);

    /** Declare the event {@code <namespace>:<name>}, fired with {@link #fire}. */
    Extension event(String name);

    /**
     * Run every script handler of a declared event whose arguments
     * the matcher accepts, in priority order. Must be called on the
     * main thread.
     *
     * @param player the event's player ({@code player()} in the body), or null
     * @param values values extension expressions can read back through {@link Call#eventValue}
     * @param argsMatch receives each handler's literal arguments
     * @return the number of handlers run
     */
    int fire(String name, Player player, Map<String, Object> values, Predicate<Map<String, Object>> argsMatch);

    /** {@link #fire} for every handler, with no event values. */
    default int fire(String name, Player player) {
        return fire(name, player, Map.of(), args -> true);
    }

    /**
     * {@link #fire}, collecting what the handlers answer: every
     * {@link Call#setEventResult} made while the matching handlers
     * run lands in the returned map, a later handler overwriting an
     * earlier one's key. Values set after a handler waits are not
     * collected. Must be called on the main thread.
     *
     * @return the results, empty when no handler set one
     */
    Map<String, Object> fireForResults(String name, Player player, Map<String, Object> values,
            Predicate<Map<String, Object>> argsMatch);

    /**
     * The literal arguments of every handler of a declared event in
     * the loaded scripts, in declaration order: for example the
     * channels an extension subscribes to on the scripts' behalf.
     * Read it again from {@link #onScriptsLoaded}, which runs after
     * every load.
     */
    List<Map<String, Object>> handlerArgs(String name);

    /**
     * Run the listener on the main thread after every script load or
     * reload (the first load included), once the new scripts are in
     * place.
     */
    Extension onScriptsLoaded(Runnable listener);

    /** Remove this registration; scripts using the namespace are refused on the next reload. */
    void unregister();
}
