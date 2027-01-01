package net.krz.skriptts;

import org.bukkit.block.Block;
import org.bukkit.inventory.ItemStack;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.BiPredicate;
import java.util.function.Function;

import static net.krz.skriptts.Values.*;

/** Text: the handlers of its node kinds, and what only they use. */
final class TextFeature extends Feature {
    TextFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("textReplace", (stmt, ctx, cont) -> {
            // Rewrite the text a scalar variable holds
            // (phase 15). A missing or non-text current value,
            // or a non-text search / replacement, leaves the
            // variable untouched (probed: a replace in an
            // unset variable is a no-op).
            Map<String, Object> target = node(stmt.get("target"));
            Object current = evalExpr(target, ctx);
            Object find = evalExpr(node(stmt.get("find")), ctx);
            Object repl = evalExpr(node(stmt.get("replacement")), ctx);
            if (current instanceof String s && find instanceof String f && repl instanceof String r) {
                boolean firstOnly = Boolean.TRUE.equals(stmt.get("firstOnly"));
                boolean caseSensitive = Boolean.TRUE.equals(stmt.get("caseSensitive"));
                storeFor(target, ctx).set(varKey(target, ctx),
                        replaceText(s, f, r, firstOnly, caseSensitive));
            }
            cont.run();
        });
        on.condition("contains", (cond, ctx) -> evalContains(
                evalExpr(node(cond.get("container")), ctx), evalExpr(node(cond.get("item")), ctx)));
        on.condition("startsWith", (cond, ctx) -> allTexts(
                evalExpr(node(cond.get("target")), ctx), evalExpr(node(cond.get("prefix")), ctx), String::startsWith));
        on.condition("endsWith", (cond, ctx) -> allTexts(
                evalExpr(node(cond.get("target")), ctx), evalExpr(node(cond.get("suffix")), ctx), String::endsWith));
        on.expression("textLength", (expr, ctx) -> mapText(evalExpr(node(expr.get("target")), ctx),
                s -> (double) s.length()));
        on.expression("substring", (expr, ctx) -> {
            Object from = evalExpr(node(expr.get("from")), ctx);
            Object to = evalExpr(node(expr.get("to")), ctx);
            if (!(from instanceof Number f) || !(to instanceof Number t)) return null;
            return mapText(evalExpr(node(expr.get("target")), ctx),
                    s -> substringOf(s, f.doubleValue(), t.doubleValue()));
        });
        on.expression("firstChars", (expr, ctx) -> {
            Object count = evalExpr(node(expr.get("count")), ctx);
            if (!(count instanceof Number c)) return null;
            return mapText(evalExpr(node(expr.get("target")), ctx),
                    s -> substringOf(s, 1, c.doubleValue()));
        });
        on.expression("lastChars", (expr, ctx) -> {
            Object count = evalExpr(node(expr.get("count")), ctx);
            if (!(count instanceof Number c)) return null;
            // Whole characters are counted, as probed: 2.5 is 2, and
            // less than 1 (or NaN, which (long) makes 0) is none.
            long whole = (long) c.doubleValue();
            if (whole < 1) return null;
            return mapText(evalExpr(node(expr.get("target")), ctx),
                    s -> substringOf(s, (double) s.length() - whole + 1, s.length()));
        });
        on.expression("charAt", (expr, ctx) -> {
            Object index = evalExpr(node(expr.get("index")), ctx);
            if (!(index instanceof Number n)) return null;
            long i = (long) n.doubleValue();
            return mapText(evalExpr(node(expr.get("target")), ctx),
                    s -> i >= 1 && i <= s.length() ? s.substring((int) i - 1, (int) i) : null);
        });
        on.expression("upperCase", (expr, ctx) -> mapText(evalExpr(node(expr.get("target")), ctx),
                s -> s.toUpperCase(Locale.ROOT)));
        on.expression("lowerCase", (expr, ctx) -> mapText(evalExpr(node(expr.get("target")), ctx),
                s -> s.toLowerCase(Locale.ROOT)));
        on.expression("parseNumber", (expr, ctx) ->
                evalExpr(node(expr.get("target")), ctx) instanceof String s ? NumberText.parse(s) : null);
        on.expression("splitText", (expr, ctx) -> {
            Object delim = evalExpr(node(expr.get("delimiter")), ctx);
            if (!(delim instanceof String d)) return null;
            boolean sensitive = Boolean.TRUE.equals(expr.get("caseSensitive"));
            Object target = evalExpr(node(expr.get("target")), ctx);
            if (target instanceof String s) return splitString(s, d, sensitive);
            if (target instanceof List<?> list) {
                List<Object> out = new ArrayList<>();
                for (Object el : list) {
                    if (el instanceof String s) out.addAll(splitString(s, d, sensitive));
                }
                return out.isEmpty() ? null : out;
            }
            return null;
        });
        on.expression("joinText", (expr, ctx) -> {
            Object source = evalExpr(node(expr.get("source")), ctx);
            String delim = "";
            if (expr.get("delimiter") != null) {
                Object d = evalExpr(node(expr.get("delimiter")), ctx);
                if (!(d instanceof String ds)) return null;
                delim = ds;
            }
            List<?> elements = source instanceof List<?> l ? l
                    : source == null ? List.of() : List.of(source);
            List<String> parts = new ArrayList<>();
            for (Object el : elements) {
                if (el instanceof String s) parts.add(s);
            }
            return parts.isEmpty() ? null : String.join(delim, parts);
        });
        on.expression(List.of("coloredText", "formattedText"), (expr, ctx) ->
            mapText(evalExpr(node(expr.get("target")), ctx), Texts::colorize));
        on.expression(List.of("uncoloredText", "unformattedText"), (expr, ctx) ->
            mapText(evalExpr(node(expr.get("target")), ctx), Texts::uncolored));
    }

    /**
     * Whether a text passes the test. Of a list every text must, and
     * there must be one; its other entries do not count (probed). The
     * same goes for a list of beginnings or endings.
     */
    private static boolean allTexts(Object target, Object part, BiPredicate<String, String> test) {
        List<String> texts = textsIn(target);
        List<String> parts = textsIn(part);
        return !texts.isEmpty() && !parts.isEmpty()
                && texts.stream().allMatch(text -> parts.stream().allMatch(p -> test.test(text, p)));
    }

    private static List<String> textsIn(Object value) {
        if (value instanceof String s) return List.of(s);
        if (!(value instanceof List<?> list)) return List.of();
        return list.stream().filter(String.class::isInstance).map(String.class::cast).toList();
    }

    /**
     * The contains condition (phase 15), as probed against the
     * real Skript 2.17.1: on texts it is a case-INSENSITIVE
     * substring test (an empty part is always contained) — the
     * asymmetry with the case-sensitive startsWith / endsWith
     * conditions is the original's own. A list contains what
     * equals one of its entries, an inventory the items it holds,
     * and any other value itself. Of several items, all must be
     * in there. A missing operand, or a non-text item for a text
     * container, is false.
     */
    private static boolean evalContains(Object container, Object item) {
        if (container == null || item == null) return false;
        if (item instanceof List<?> all) {
            // An empty list of values is contained in nothing
            // (vacuous truth would pass every check, issue #235).
            if (all.isEmpty()) return false;
            for (Object one : all) if (!evalContains(container, one)) return false;
            return true;
        }
        if (container instanceof List<?> list) {
            for (Object el : list) {
                if (valuesEqual(item, el)) return true;
            }
            return false;
        }
        // A text, unless it is the name of an item (see valuesEqual).
        if (container instanceof String s && !(item instanceof ItemStack || item instanceof Block)) {
            if (!(item instanceof String p)) return false;
            // In a formatted text, codes are found however they are written (probed).
            if (Texts.isFormatted(s) || Texts.isFormatted(p)) {
                s = Texts.colorizeKeepingEnd(s);
                p = Texts.colorizeKeepingEnd(p);
            }
            return s.toLowerCase(Locale.ROOT).contains(p.toLowerCase(Locale.ROOT));
        }
        ItemStack[] stacks = Items.stacksIn(container);
        return stacks != null ? Items.holds(stacks, Items.toItemStack(item)) : valuesEqual(item, container);
    }

    // ------------------------------------------------------------------
    // Text operations (phase 15)
    // ------------------------------------------------------------------

    /**
     * Apply a text function to a value: a text maps directly; a
     * list maps its text elements element-wise, dropping elements
     * that are not texts and results that have no value (an
     * all-empty mapping has no value) — the plural %texts%
     * behavior of the original. Anything else has no value.
     */
    private static Object mapText(Object value, Function<String, Object> f) {
        if (value instanceof String s) return f.apply(s);
        if (value instanceof List<?> list) {
            List<Object> out = new ArrayList<>();
            for (Object el : list) {
                if (el instanceof String s) {
                    Object r = f.apply(s);
                    if (r != null) out.add(r);
                }
            }
            return out.isEmpty() ? null : out;
        }
        return null;
    }

    /**
     * The fitted substring (probed): `from` is clamped UP to 1 and
     * `to` DOWN to the length; when the fitted from exceeds the
     * fitted to there is no value. Indices count UTF-16 code
     * units, like Java strings — an emoji is 2. Arguments are
     * truncated toward zero, the engine's usual numeric coercion.
     */
    private static String substringOf(String s, double from, double to) {
        long f = Math.max((long) from, 1L);
        long t = Math.min((long) to, (long) s.length());
        if (f > t) return null;
        return s.substring((int) f - 1, (int) t);
    }

    /** Index of a literal (never regex) match at or after `from`, or -1. */
    private static int indexOfLiteral(String text, String delim, int from, boolean caseSensitive) {
        int max = text.length() - delim.length();
        for (int i = Math.max(from, 0); i <= max; i++) {
            if (text.regionMatches(!caseSensitive, i, delim, 0, delim.length())) return i;
        }
        return -1;
    }

    /**
     * Split with the probed semantics: the delimiter matches
     * literally and case-insensitively unless caseSensitive; the
     * trailing empty part is kept (so "a,b,,c," is 5 parts); a
     * text without the delimiter is one part; an empty text is one
     * empty part; an empty delimiter yields one part per character
     * plus a trailing empty part.
     */
    private static List<Object> splitString(String text, String delim, boolean caseSensitive) {
        List<Object> out = new ArrayList<>();
        if (delim.isEmpty()) {
            for (int i = 0; i < text.length(); i++) out.add(text.substring(i, i + 1));
            out.add("");
            return out;
        }
        int pos = 0;
        while (true) {
            int hit = indexOfLiteral(text, delim, pos, caseSensitive);
            if (hit < 0) break;
            out.add(text.substring(pos, hit));
            pos = hit + delim.length();
        }
        out.add(text.substring(pos));
        return out;
    }

    /**
     * Literal replace with the probed semantics: matching is
     * case-insensitive unless caseSensitive, the replacement is
     * used verbatim ("$1" and "\" stay literal), and an empty
     * search text inserts the replacement at every gap (all) or
     * only at the start (first).
     */
    private static String replaceText(String text, String find, String repl,
                                      boolean firstOnly, boolean caseSensitive) {
        if (find.isEmpty()) {
            if (firstOnly) return repl + text;
            StringBuilder sb = new StringBuilder();
            sb.append(repl);
            for (int i = 0; i < text.length(); i++) sb.append(text.charAt(i)).append(repl);
            return sb.toString();
        }
        StringBuilder sb = new StringBuilder();
        int pos = 0;
        while (true) {
            int hit = indexOfLiteral(text, find, pos, caseSensitive);
            if (hit < 0) break;
            sb.append(text, pos, hit).append(repl);
            pos = hit + find.length();
            if (firstOnly) break;
        }
        sb.append(text, pos, text.length());
        return sb.toString();
    }
}
