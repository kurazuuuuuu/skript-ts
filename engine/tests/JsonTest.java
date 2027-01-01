package net.krz.skriptts;

import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;

/**
 * Unit checks for Json, run by engine/test.sh: whole numbers are
 * written as Formatter writes them with "%.0f", which was how all of
 * them were written and what the stored variables depend on; and
 * sharing equal texts changes nothing about what is read.
 */
public final class JsonTest {
    private static int failures = 0;

    private static void check(boolean condition, String label) {
        if (condition) {
            System.out.println("ok - " + label);
        } else {
            failures++;
            System.out.println("FAIL - " + label);
        }
    }

    private static void writesWholeNumbers() {
        double[] edges = {0, 1, -1, 1e9, 0x1p53 - 1, 0x1p53, 0x1p53 + 2, -0x1p53, -0x1p53 + 1, 0x1p63, -0x1p63, 1e18, 1e22, 1e300};
        int different = 0;
        for (double edge : edges) {
            if (!Json.write(edge).equals(String.format(Locale.ROOT, "%.0f", edge))) different++;
        }
        Random random = new Random(1);
        for (int i = 0; i < 200_000; i++) {
            double number = Math.rint((random.nextDouble() - 0.5) * Math.pow(2, random.nextInt(70)));
            // The negative zero has a case of its own below.
            if (number == 0) continue;
            if (!Json.write(number).equals(String.format(Locale.ROOT, "%.0f", number))) different++;
        }
        check(different == 0, "whole numbers are written as Formatter does (" + different + " differ)");
        check(Json.write(-0.0).equals("-0"), "and the negative zero with its sign");
    }

    private static void sharesTexts() {
        String text = "{\"kind\":\"kind\",\"a\":[{\"kind\":\"text\",\"value\":\"\\u0061\"},[],{}],\"b\":{\"a\":1,\"c\":null}}";
        Map<String, String> shared = new HashMap<>();
        Object first = Json.parse(text, shared);
        Object second = Json.parse("[\"text\",\"a\"]", shared);
        check(first.equals(Json.parse(text)) && Json.write(first).equals(Json.write(Json.parse(text))),
                "with shared texts, the same is read in the same order");
        Map<?, ?> root = (Map<?, ?>) first;
        Map<?, ?> inner = (Map<?, ?>) ((List<?>) root.get("a")).get(0);
        check(root.keySet().iterator().next() == root.get("kind") && inner.get("kind") == ((List<?>) second).get(0)
                && inner.get("value") == ((List<?>) second).get(1), "equal texts are one object, across files, too");
        check(root.get("kind") == "kind", "the same as a literal");
    }

    public static void main(String[] args) {
        writesWholeNumbers();
        sharesTexts();

        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all JSON checks passed");
    }
}
