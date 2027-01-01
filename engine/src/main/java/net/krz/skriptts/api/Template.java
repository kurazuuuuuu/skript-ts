package net.krz.skriptts.api;

import java.util.List;

/**
 * A {@code template} argument: the script's literal text and the
 * values of the expressions between it, kept apart. The literal
 * text is the script author's own (for example SQL); the values are
 * runtime data, to be bound or escaped by the handler, never pasted
 * in as they are.
 */
public interface Template {

    /** The literal text with every value replaced by {@code hole}. */
    String join(String hole);

    /** The values of the expressions, in order. */
    List<Object> values();

    /**
     * The values as the parameters of a prepared statement take them:
     * text, numbers, booleans and null as they are, anything else as the
     * text that a script shows for it.
     */
    List<Object> parameters();
}
