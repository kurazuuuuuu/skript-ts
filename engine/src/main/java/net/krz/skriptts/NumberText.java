package net.krz.skriptts;

import java.util.regex.Pattern;

/** Numbers written as text, in the forms that `parsed as number` takes in Skript (probed). */
final class NumberText {
    private static final Pattern WHOLE = Pattern.compile("-?[0-9]+(_[0-9]+)*");
    private static final Pattern NUMBER = Pattern.compile(WHOLE + "(\\.[0-9]+(_[0-9]+)*)?([eE][+-]?[0-9]+|%)?");

    private NumberText() {}

    /** The number that the whole text is, or null. */
    static Double parse(String text) {
        if (!NUMBER.matcher(text).matches()) return null;
        String digits = text.replace("_", "");
        double value = digits.endsWith("%")
                ? Double.parseDouble(digits.substring(0, digits.length() - 1)) / 100
                : Double.parseDouble(digits);
        if (Double.isInfinite(value)) return null;
        // "-0" is a whole number, which has no negative zero; "-0.0" keeps it.
        return value == 0 && WHOLE.matcher(text).matches() ? 0.0 : value;
    }
}
