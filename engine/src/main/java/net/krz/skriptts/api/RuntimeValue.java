package net.krz.skriptts.api;

/**
 * A value of an extension's own that scripts pass on: what one of its
 * expressions yields and its other constructs take, like a connection.
 * A variable keeps it until the server stops; it is never saved.
 * When one of these methods fails or gives null, the name of the class
 * is used.
 */
public interface RuntimeValue {

    /** How it reads in a text. Scripts can show it to players, so it must not give away a password. */
    String display();

    /** What it is, for messages to the script's author: "data source". */
    String typeName();
}
