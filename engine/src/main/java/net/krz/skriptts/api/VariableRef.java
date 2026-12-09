package net.krz.skriptts.api;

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
}
