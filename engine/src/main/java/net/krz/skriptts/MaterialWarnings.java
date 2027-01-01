package net.krz.skriptts;

import java.util.HashSet;
import java.util.Set;
import java.util.logging.Logger;

/**
 * One warning per distinct unknown item/block name.
 *
 * Paint fills, the paint replace option, setBlockAt, giveItem and
 * the with... item builders resolve item names through
 * Engine.materialOf; a name that resolves to
 * no material used to be a silent no-op (a misspelled name such
 * as "stnoe" painted nothing and logged nothing). Now the first
 * resolution attempt for each distinct name logs one warning,
 * and later attempts with the same name stay quiet, so a fill
 * evaluated per block or a statement re-run per event cannot
 * spam the log. Names are compared exactly as written (after
 * trimming); behavior is otherwise unchanged — an unknown name
 * still resolves to no material and the operation stays a no-op.
 */
final class MaterialWarnings {

    /**
     * Names remembered (and warned about) at most this many: past
     * the cap, unknown names stay silent rather than growing the
     * set and the log without bound when a script feeds arbitrary
     * runtime strings into a material slot.
     */
    private static final int MAX_WARNED_NAMES = 256;

    private final Logger logger;
    private final Set<String> warned = new HashSet<>();

    MaterialWarnings(Logger logger) {
        this.logger = logger;
    }

    /**
     * Warn about {@code name} unless it was already warned about.
     *
     * @return true when this call logged the warning, false when
     *         the name is null/blank or was already reported
     */
    boolean warnOnce(String name) {
        if (name == null) return false;
        String trimmed = name.trim();
        if (trimmed.isEmpty()) return false;
        synchronized (warned) {
            if (warned.contains(trimmed) || warned.size() >= MAX_WARNED_NAMES) return false;
            warned.add(trimmed);
        }
        if (logger != null) {
            logger.warning(
                    "skript-ts: unknown item/block name '" + trimmed + "' resolves to no material"
                            + " (nothing is given, painted or placed for it;"
                            + " check the spelling against the canonical material names)");
        }
        return true;
    }
}
