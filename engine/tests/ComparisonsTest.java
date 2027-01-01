package net.krz.skriptts;

import java.util.List;

/**
 * Unit checks for comparing numbers and lists, run by engine/test.sh.
 * The expectations were measured on Skript 2.17.1; what needs a
 * server (items, blocks, entities) is in
 * examples/behavior/comparisons.behavior.ts.
 */
public final class ComparisonsTest {
    private static int failures = 0;

    private static void check(Object expected, Object actual, String label) {
        boolean ok = java.util.Objects.equals(expected, actual);
        if (!ok) failures++;
        System.out.println((ok ? "ok - " : "FAIL - ") + label + (ok ? "" : " (got " + actual + ")"));
    }

    public static void main(String[] args) {
        check(0, Values.compareNumbers(0.1 + 0.2, 0.3), "0.1 + 0.2 is 0.3");
        check(0, Values.compareNumbers(1e6 + 1e-11, 1e6), "a difference below 1e-10 is none");
        check(1, Values.compareNumbers(1 + 1e-9, 1), "a difference above 1e-10 is one");
        check(0, Values.compareNumbers(Double.NaN, Double.NaN), "NaN is NaN");
        check(-1, Values.compareNumbers(Double.NaN, 1), "NaN is less than 1");
        check(-1, Values.compareNumbers(1, Double.NaN), "1 is less than NaN");
        check(0, Values.compareNumbers(Double.POSITIVE_INFINITY, Double.POSITIVE_INFINITY), "infinity is infinity");

        check(0, Values.relation("a", "A"), "equal texts are neither greater nor less");
        check(null, Values.relation("a", "b"), "other texts have no order");
        check(null, Values.relation(null, null), "two missing values have no order");

        List<Object> mixed = List.of(3.0, 1.0);
        List<Object> same = List.of(3.0, 3.0);
        check(true, Values.valuesEqual(same, 3.0), "(3, 3) is 3");
        check(false, Values.valuesEqual(mixed, 3.0), "(3, 1) is not 3");
        check(true, Values.valuesEqual(mixed, List.of(3.0, 1.0)), "(3, 1) is (3, 1)");
        check(false, Values.valuesEqual(mixed, List.of(1.0, 3.0)), "(3, 1) is not (1, 3)");
        check(false, Values.valuesEqual(mixed, null), "a list is not a missing value");
        check(false, Values.valuesEqual(List.of(), 3.0), "an empty list is not any value");
        check(false, Values.valuesEqual(List.of(), List.of()), "an empty list is not even itself");
        check(false, Values.valuesEqual(3.0, List.of()), "no value is an empty list");
        check(null, Values.relation(List.of(), 0.0), "an empty list has no order against 0");
        check(false, Values.forAll(List.of(), 1.0, (a, b) -> true), "forAll over an empty list never holds");

        if (failures > 0) throw new AssertionError(failures + " checks failed");
    }
}
