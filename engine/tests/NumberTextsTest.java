package net.krz.skriptts;

import java.util.Random;

/**
 * Unit checks for reading a list index as a number, run by
 * engine/test.sh. Engine rejects most texts without calling
 * Double.parseDouble, whose exceptions are slow; the rule itself
 * stays "whatever parseDouble reads as a finite number".
 *
 * The cases compare Engine.decodeIndex with that plain rule, for
 * listed texts and for random ones (fixed seed) made of the
 * characters that occur in number literals.
 */
public final class NumberTextsTest {
    private static final int RANDOM_TEXTS = 1_000_000;
    private static final String CHARACTERS = "0123456789012345+-..eExXpPaAfFdDnNiI \t:_";
    private static final String[] TEXTS = {
        "", " ", "name", "fafca20c-e1f7-4c1c-90d5-000000000001", "deadbeef", "1e", "1e+", "+", "-", ".", "+.e1",
        "nan", "NaN", "infinity", "-Infinity", "1e999", "-1e999",
        "0", "-0", "5", "05", "+5", "-5", "2.5", ".5", "5.", "-.5e-3", "1E5", "1e-400", "9007199254740993",
        " 12 ", "\t12\n", "\u00001\u001f", "1 2", "\u00a01", "\u30001", "\uff11\uff12", "\u0661",
        "1f", "1F", "1d", "1D", "1e5f", "1fd", "1l", "1_000", "1,000", "0b1",
        "0x", "0x1", "0x1p3", "0X1.8P-1", "-0x1p3d", "0x1p", "00x1p3",
    };

    private static int failures = 0;

    private static void check(boolean condition, String label) {
        if (condition) {
            System.out.println("ok - " + label);
        } else {
            failures++;
            System.out.println("FAIL - " + label);
        }
    }

    /** The rule: a finite number that parseDouble reads, or the text itself. */
    private static Object plain(String text) {
        try {
            double d = Double.parseDouble(text);
            return Double.isFinite(d) ? (Object) d : text;
        } catch (NumberFormatException e) {
            return text;
        }
    }

    public static void main(String[] args) {
        for (String text : TEXTS) {
            Object expected = plain(text);
            Object actual = Engine.decodeIndex(text);
            check(expected.equals(actual), "\"" + text + "\" reads as " + expected + " (got " + actual + ")");
        }

        Random random = new Random(1);
        int numbers = 0;
        int different = 0;
        String example = "";
        for (int i = 0; i < RANDOM_TEXTS; i++) {
            StringBuilder text = new StringBuilder();
            for (int left = random.nextInt(8); left >= 0; left--) {
                text.append(CHARACTERS.charAt(random.nextInt(CHARACTERS.length())));
            }
            Object expected = plain(text.toString());
            if (expected instanceof Double) numbers++;
            if (!expected.equals(Engine.decodeIndex(text.toString()))) {
                different++;
                example = ", such as \"" + text + "\"";
            }
        }
        check(different == 0, RANDOM_TEXTS + " random texts read like parseDouble (" + different + " differ" + example + ")");
        check(numbers > RANDOM_TEXTS / 20, "the random texts include numbers (" + numbers + ")");

        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all number text checks passed");
    }
}
