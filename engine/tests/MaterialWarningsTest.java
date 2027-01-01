package net.krz.skriptts;

import java.util.ArrayList;
import java.util.List;
import java.util.logging.Handler;
import java.util.logging.LogRecord;
import java.util.logging.Logger;
import org.bukkit.Material;

/**
 * Unit checks for unknown item/block name warnings (paint
 * fills, the paint replace option and setBlockAt), run by
 * engine/test.sh: one warning per distinct name, none for
 * known names or missing values, and resolution otherwise
 * unchanged (unknown still yields no material).
 */
public final class MaterialWarningsTest {
    private static int failures = 0;

    private static void check(boolean condition, String label) {
        if (condition) {
            System.out.println("ok - " + label);
        } else {
            failures++;
            System.out.println("FAIL - " + label);
        }
    }

    /** A logger capturing every record it is handed. */
    private static final class CapturingLogger {
        final Logger logger = Logger.getLogger("MaterialWarningsTest");
        final List<String> messages = new ArrayList<>();

        CapturingLogger() {
            logger.setUseParentHandlers(false);
            logger.addHandler(new Handler() {
                @Override public void publish(LogRecord record) {
                    messages.add(record.getMessage());
                }
                @Override public void flush() { }
                @Override public void close() { }
            });
        }
    }

    public static void main(String[] args) {
        CapturingLogger capturing = new CapturingLogger();

        MaterialWarnings warnings = new MaterialWarnings(capturing.logger);
        check(warnings.warnOnce("stnoe"), "first sight of an unknown name warns");
        check(!warnings.warnOnce("stnoe"), "the same name does not warn again");
        check(!warnings.warnOnce("  stnoe  "), "trimming keeps the same distinct name");
        check(warnings.warnOnce("stone bricks typo"), "a different unknown name warns");
        check(!warnings.warnOnce(null), "null never warns");
        check(!warnings.warnOnce("   "), "a blank name never warns");
        check(capturing.messages.size() == 2, "exactly two warnings were logged: " + capturing.messages);
        check(capturing.messages.get(0).contains("stnoe"), "the warning names the bad name");
        check(capturing.messages.get(0).contains("no material"), "the warning says it resolves to no material");

        // Integration through Engine.materialOf, the resolution
        // path paint fills, the replace option and setBlockAt use.
        Engine engine = new Engine(null, capturing.logger);
        check(engine.materialOf("stnoe") == null, "an unknown name still resolves to no material");
        check(capturing.messages.size() == 3, "materialOf warned once for the new Engine instance");
        check(engine.materialOf("stnoe") == null, "re-resolving stays a no-op");
        check(capturing.messages.size() == 3, "re-resolving does not warn again");
        check(engine.materialOf("stone") == Material.STONE, "a known spaced name resolves");
        check(engine.materialOf("minecraft:stone_bricks") == Material.STONE_BRICKS,
                "a namespaced id resolves");
        check(engine.materialOf(null) == null, "a missing value yields no material");
        check(capturing.messages.size() == 3, "known names and missing values never warn");

        // giveItem and the with... builders go through Engine.itemOf.
        Engine giving = new Engine(null, capturing.logger);
        check(giving.itemOf("ruby") == null, "an unknown name is no item");
        check(capturing.messages.size() == 4 && capturing.messages.get(3).contains("'ruby'"),
                "itemOf warned about the name");
        check(giving.itemOf("ruby") == null && giving.itemOf(null) == null, "no item, the second time and for no value");
        check(capturing.messages.size() == 4, "neither of them warns");

        // The remembered set is capped: past the cap, new unknown
        // names stay silent instead of growing set and log forever.
        MaterialWarnings capped = new MaterialWarnings(capturing.logger);
        int logged = 0;
        for (int i = 0; i < 300; i++) {
            if (capped.warnOnce("unknown-" + i)) logged++;
        }
        check(logged == 256, "warnings stop at the cap (logged " + logged + ")");
        check(capturing.messages.size() == 4 + 256, "the cap bounds the log lines too");

        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all material-warning checks passed");
    }
}
