package net.krz.skriptts.api;

/**
 * Evaluates an extension expression. Return null for "no value".
 * Return numbers as any {@link Number} (the engine stores them as
 * Double), texts as String, truth values as Boolean, and Bukkit
 * objects (Player, Entity, Location, ItemStack, World, Block) as
 * themselves. An exception is logged and yields no value.
 */
@FunctionalInterface
public interface ExpressionHandler {
    Object eval(Call call);
}
