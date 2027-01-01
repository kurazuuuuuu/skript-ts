package net.krz.skriptts.api;

import java.util.List;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;

/**
 * One evaluation of an extension construct. Expression arguments are
 * evaluated when read; literal arguments are returned as written.
 * Every accessor returns null when the argument is absent, has no
 * value, or is of another type — except {@link #item(String)},
 * which also stacks a text naming a material.
 */
public interface Call {

    /** The construct id, {@code <namespace>:<name>}. */
    String id();

    /** Whether the script gave the argument. */
    boolean has(String arg);

    /** The argument's value: Double, String, Boolean, a Bukkit object, or an engine value. */
    Object value(String arg);

    /** The argument as text, formatted the way the engine prints values in messages. */
    String text(String arg);

    Double number(String arg);

    Boolean bool(String arg);

    Player player(String arg);

    Entity entity(String arg);

    /** Also an entity's position, the center of a block, or where an offline player left. */
    Location location(String arg);

    /**
     * The argument as a stack: a stack passes through, and a text
     * naming a material — a bare item name, or any text value
     * naming one — becomes a stack of one (a bare {@code air} as
     * the empty stack). Null for anything else.
     */
    ItemStack item(String arg);

    World world(String arg);

    /** A {@code textListLiteral} argument, or null. */
    List<String> textList(String arg);

    /** A {@code template} argument, or null. */
    Template template(String arg);

    /** A {@code variable} argument, or null. */
    VariableRef variable(String arg);

    /** The player of the running trigger ({@code player()}), or null. */
    Player eventPlayer();

    /** A value passed to {@link Extension#fire} for the running event, or null. */
    Object eventValue(String key);

    /**
     * Answer the running event: the value lands in the map
     * {@link Extension#fireForResults} returns. Does nothing in an
     * event fired with {@link Extension#fire}, outside an event, or
     * after the handler waited.
     */
    void setEventResult(String key, Object value);
}
