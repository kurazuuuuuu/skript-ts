package net.krz.skriptts;

import org.bukkit.entity.EntityType;
import org.bukkit.entity.TextDisplay;
import org.bukkit.entity.Zombie;

import java.lang.reflect.Proxy;

/**
 * Unit checks for comparing an entity with a type name, run by
 * engine/test.sh. The samples cannot hold them: Skript reads such
 * a name in a command as an entity of the command.
 */
public final class EntityNamesTest {
    private static int failures = 0;

    private static void check(boolean condition, String label) {
        if (!condition) failures++;
        System.out.println((condition ? "ok - " : "FAIL - ") + label);
    }

    private static Object fake(Class<?> type, EntityType kind) {
        return Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type}, (self, method, args) -> {
            if (method.getName().equals("getType")) return kind;
            throw new UnsupportedOperationException(method.getName());
        });
    }

    public static void main(String[] args) {
        Object text = fake(TextDisplay.class, EntityType.TEXT_DISPLAY);
        check("display".equals(Values.typeNameOf(text)), "a display's type is display");
        check(Values.valuesEqual(text, "display") && Values.valuesEqual("Text Display", text),
                "a display equals display and its own kind");
        check(!Values.valuesEqual(text, "block display"), "but no other kind");
        check(!Values.valuesEqual(Values.typeNameOf(text), "text display"), "and its type is only display");
        Object zombie = fake(Zombie.class, EntityType.ZOMBIE);
        check(Values.valuesEqual(zombie, "zombie") && !Values.valuesEqual(zombie, "display"),
                "any other entity equals its type name");

        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all entity name checks passed");
    }
}
