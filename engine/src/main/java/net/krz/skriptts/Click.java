package net.krz.skriptts;

import org.bukkit.inventory.EquipmentSlot;

/**
 * What the handlers of a click are told about one of its events: a click
 * is reported once for each hand, or more (see BlockEventsFeature).
 *
 * @param slot the hand it is about
 * @param first whether it is the first of the click, with either hand
 * @param firstOfHand whether it is the first of this hand on what it clicked
 */
record Click(EquipmentSlot slot, boolean first, boolean firstOfHand) {

    /** Whether a handler with this {@code hand} option ("main", "off", "any" or null) runs. */
    boolean isFor(Object option) {
        return option == null ? first : firstOfHand && ("any".equals(option) || hand().equals(option));
    }

    String hand() {
        return slot == EquipmentSlot.OFF_HAND ? "off" : "main";
    }
}
