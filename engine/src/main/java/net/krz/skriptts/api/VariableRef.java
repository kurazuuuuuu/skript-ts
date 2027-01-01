package net.krz.skriptts.api;

import java.util.Map;

/**
 * A {@code variable} argument: a script variable resolved to its
 * storage name (indices evaluated). Use it on the main thread.
 */
public interface VariableRef {

    /** The storage name, for example {@code scores::3}. */
    String name();

    /** The current value, or null when the variable is not set. */
    Object get();

    /** Set the value; null deletes the variable. */
    void set(Object value);

    /**
     * Set the value and replace the variable's entries: with the key
     * {@code name::1} the entry {@code scores::name::1} of the variable
     * {@code scores}. Every other entry is deleted. The parts between
     * {@code ::} are indices as in a script, so they have no case, and a
     * number has one form: {@code Name::01} is the same key. Numbers
     * are rounded to two decimals, and one as long as an id of 18 digits
     * loses its last ones. Of the entries that get the same key, the
     * last one stays.
     */
    void setWithEntries(Object value, Map<String, Object> entries);
}
