package net.krz.skriptts;

/**
 * Unit checks for table key segments, run by engine/test.sh.
 * Entry and literal keys take the builder's canonical form
 * (JavaScript Number reading): "05" and "0x10" canonicalize,
 * "1d" does not, even though Double.parseDouble reads "1d"
 * as a number — the two runtimes diverged there (probed
 * against Skript 2.17.1: "1d" is its own text key).
 */
public final class TablesSegmentsTest {
    private static int failures = 0;

    private static void check(String text, String expected) {
        String actual = Engine.tableEntrySegment(text);
        if (expected.equals(actual)) {
            System.out.println("ok - \"" + text + "\" -> \"" + actual + "\"");
        } else {
            failures++;
            System.out.println("FAIL - \"" + text + "\" -> \"" + actual + "\" (expected \"" + expected + "\")");
        }
    }

    public static void main(String[] args) {
        check("bread", "bread");
        check("BREAD", "bread");
        check("5", "5");
        check("05", "5");
        check("5.0", "5");
        check("0.50", "0.5");
        check("5e0", "5");
        check("+5", "5");
        check("-0", "0");
        check("0x10", "16");
        check("0X10", "16");
        check("-0x10", "-0x10");
        check("+0x10", "+0x10");
        check("1.005", "1");
        check("1.125", "1.13");
        check("2.675", "2.67");
        check("-1.125", "-1.13");
        check("-0.001", "-0");
        check("0.001", "0");
        check("0b101", "5");
        check("0o17", "15");
        check("1d", "1d");
        check("1f", "1f");
        check("1_000", "1_000");
        check("0x1p3", "0x1p3");
        check("Infinity", "infinity");
        check("big mac", "big mac");

        if (!"5".equals(Engine.tableLiteralSegment("05"))) {
            failures++;
            System.out.println("FAIL - literal \"05\" segment is " + Engine.tableLiteralSegment("05"));
        }
        if (!"16".equals(Engine.tableLiteralSegment(16))) {
            failures++;
            System.out.println("FAIL - literal 16 segment is " + Engine.tableLiteralSegment(16));
        }

        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all table segment checks passed");
    }
}
