package net.krz.skriptts;

import net.krz.skriptts.api.RuntimeValue;
import net.krz.skriptts.Engine.SlotRef;
import net.kyori.adventure.text.serializer.legacy.LegacyComponentSerializer;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.OfflinePlayer;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.boss.BossBar;
import org.bukkit.boss.KeyedBossBar;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.InventoryHolder;
import org.bukkit.inventory.ItemStack;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static net.krz.skriptts.Items.*;
import static net.krz.skriptts.Values.*;

/** Text rendering: color codes, and the text form of every value. Shared by the features. */
final class Texts {

    private Texts() {
    }

    /** Whether a value carries an integral number type (long and friends), as opposed to a double. */
    static boolean isIntegralNumber(Number n) {
        return n instanceof Long || n instanceof Integer || n instanceof Short
                || n instanceof Byte || n instanceof java.math.BigInteger;
    }

    // ------------------------------------------------------------------
    // Color parsing (phase 15)
    //
    // Skript 2.17 texts are components: literals, `colored` and
    // `formatted` all parse & codes and MiniMessage-style tags.
    // This engine's values are legacy-coded strings, so parsing
    // converts to § codes: & + a valid code char becomes § + the
    // lowercased code (the &x hex sequence falls out of the same
    // rule), and tags map through the tables below with a style
    // stack, so a closing tag restores the formatting that was
    // active outside it (a §r plus the surviving codes — the
    // legacy encoding of the component tree). Unknown tags,
    // stray closing tags and the &#RRGGBB form stay literal
    // text (all probed), and so do the tags that have no § code:
    // gradients, rainbows, clicks, hovers and the like. Formatting codes at the very end of a
    // text format no characters and are dropped, which keeps a
    // parsed value equal to the equivalent hand-written § literal.
    // ------------------------------------------------------------------

    /** The color names that <color:...> takes, as § codes. */
    private static final Map<String, String> COLORS = Map.ofEntries(
            Map.entry("black", "§0"), Map.entry("dark_blue", "§1"),
            Map.entry("dark_green", "§2"), Map.entry("dark_aqua", "§3"),
            Map.entry("dark_red", "§4"), Map.entry("dark_purple", "§5"),
            Map.entry("gold", "§6"), Map.entry("gray", "§7"), Map.entry("grey", "§7"),
            Map.entry("dark_gray", "§8"), Map.entry("dark_grey", "§8"),
            Map.entry("blue", "§9"), Map.entry("green", "§a"),
            Map.entry("aqua", "§b"), Map.entry("red", "§c"),
            Map.entry("light_purple", "§d"), Map.entry("yellow", "§e"), Map.entry("white", "§f"));

    /** Names of Skript's own for a color, which work as a tag only (all probed). */
    private static final Map<String, String> SKRIPT_COLORS = Map.ofEntries(
            Map.entry("dark_cyan", "§3"), Map.entry("cyan", "§3"), Map.entry("dark_turquoise", "§3"),
            Map.entry("purple", "§5"),
            Map.entry("orange", "§6"), Map.entry("dark_yellow", "§6"),
            Map.entry("silver", "§7"), Map.entry("light_gray", "§7"), Map.entry("light_grey", "§7"),
            Map.entry("dark_silver", "§8"),
            Map.entry("light_blue", "§9"), Map.entry("indigo", "§9"),
            Map.entry("lime", "§a"), Map.entry("light_green", "§a"),
            Map.entry("light_aqua", "§b"), Map.entry("light_cyan", "§b"), Map.entry("turquoise", "§b"),
            Map.entry("light_red", "§c"),
            Map.entry("magenta", "§d"), Map.entry("pink", "§d"),
            Map.entry("light_yellow", "§e"),
            Map.entry("brown", "§x§8§3§5§4§3§2"));

    private static final Pattern HEX_TAG = Pattern.compile("#+([0-9a-f]{1,7})");

    /** The named styles (and their aliases) as legacy code chars. */
    private static final Map<String, Character> STYLE_TAGS = Map.ofEntries(
            Map.entry("bold", 'l'), Map.entry("b", 'l'),
            Map.entry("italic", 'o'), Map.entry("i", 'o'), Map.entry("em", 'o'),
            Map.entry("underlined", 'n'), Map.entry("underline", 'n'), Map.entry("u", 'n'),
            Map.entry("strikethrough", 'm'), Map.entry("st", 'm'),
            Map.entry("obfuscated", 'k'), Map.entry("obf", 'k'), Map.entry("magic", 'k'));

    private static boolean isCodeChar(char c) {
        return "0123456789abcdefklmnorx".indexOf(Character.toLowerCase(c)) >= 0;
    }

    /** One open tag on the color parser's stack: a color (its § codes), or a style that it turns on or off. */
    private record TagFrame(String tag, String color, char style, boolean on) {}

    /** Mutable style state for one colorize pass. */
    static final class ColorState {
        String color = null;
        final LinkedHashSet<Character> styles = new LinkedHashSet<>();
        final List<TagFrame> stack = new ArrayList<>();
        /** Whether \\<red> keeps its backslash, for a text that is read again. */
        boolean keepEscapes;

        /** What one more open tag does: a color turns all styles off, as its code does (probed). */
        void apply(TagFrame frame) {
            if (frame.color() != null) {
                color = frame.color();
                styles.clear();
            } else if (frame.on()) {
                styles.add(frame.style());
            } else {
                styles.remove(frame.style());
            }
        }

        /** Recompute color/styles from the surviving stack frames. */
        void recompute() {
            color = null;
            styles.clear();
            stack.forEach(this::apply);
        }

        /** Append the legacy encoding of the full state: §r, then the color, then the styles. */
        void emitState(StringBuilder out) {
            out.append('§').append('r');
            if (color != null) out.append(color);
            for (char s : styles) out.append('§').append(s);
        }
    }

    /**
     * Parse & codes and named tags in a text into § formatting codes.
     * A text keeps them as they are written until something shows it
     * (probed); see Engine#evalShown.
     */
    static String colorize(String s) {
        return stripTrailingCodes(colorizeKeepingEnd(s));
    }

    /** colorize, with the codes at the end that format nothing. */
    static String colorizeKeepingEnd(String s) {
        StringBuilder out = new StringBuilder();
        colorizeInto(s, new ColorState(), out);
        return out.toString();
    }

    /**
     * A text without codes and tags, also without those that only
     * appear when others are gone, as in "<<red>red>". An escaped tag
     * stays escaped, so that it is text when shown (all probed).
     */
    static String uncolored(String s) {
        String before;
        do {
            before = s;
            StringBuilder out = new StringBuilder();
            ColorState state = new ColorState();
            state.keepEscapes = true;
            colorizeInto(s, state, out);
            s = stripColors(out.toString());
        } while (!s.equals(before));
        return s;
    }

    /** Whether a text has § codes: it was made for display, and is not as the script wrote it. */
    static boolean isFormatted(String s) {
        return s.indexOf('\u00a7') >= 0;
    }

    private static final Pattern NEWLINE = Pattern.compile("(?<!\\\\)<(?:newline|br)/?>", Pattern.CASE_INSENSITIVE);

    /** <newline> and <br> count only in what the script writes out where a text is shown (probed). */
    static String withNewlines(String written) {
        return written.indexOf('<') < 0 ? written : NEWLINE.matcher(written).replaceAll("\n");
    }

    /** The tags in a text that is formatted already, such as a name that was read, stay text in a longer one (probed). */
    static String escapeTags(String s) {
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            int end = c == '<' ? s.indexOf('>', i) : -1;
            if (end > i + 1 && (i == 0 || s.charAt(i - 1) != '\\') && isTag(s.substring(i + 1, end))) out.append('\\');
            out.append(c);
        }
        return out.toString();
    }

    private static boolean isTag(String tag) {
        String name = tag.toLowerCase(Locale.ROOT).replaceFirst("^/", "").replaceFirst("/$", "");
        return name.equals("reset") || name.equals("r") || openTag(name) != null || openTag(name.replace(' ', '_')) != null;
    }

    /**
     * The colorize parse loop, writing into {@code out} under a
     * caller-supplied style state and WITHOUT the trailing-code
     * strip: a format is parsed as one text (see renderParts), so
     * the state — and codes that format no character YET — must
     * survive across its parts. Single-value callers use
     * {@link #colorize(String)}, which strips at the end.
     */
    static void colorizeInto(String s, ColorState state, StringBuilder out) {
        int i = 0;
        while (i < s.length()) {
            char c = s.charAt(i);
            if (c == '&' && i + 1 < s.length() && isCodeChar(s.charAt(i + 1))) {
                out.append('§').append(Character.toLowerCase(s.charAt(i + 1)));
                i += 2;
                continue;
            }
            if (c == '\\' && s.startsWith("\\<", i + 1)) {
                out.append(state.keepEscapes ? "\\\\" : "\\");
                i += 2;
                continue;
            }
            if (c == '\\' && s.startsWith("<", i + 1)) {
                // An escaped tag is text, without the backslash (probed).
                out.append(state.keepEscapes ? "\\<" : "<");
                i += 2;
                continue;
            }
            if (c == '<') {
                int end = s.indexOf('>', i);
                if (end > i + 1 && applyTag(s.substring(i + 1, end), state, out)) {
                    i = end + 1;
                    continue;
                }
            }
            out.append(c);
            i++;
        }
    }

    /**
     * Apply one tag (the text between < and >) to the parser
     * state, appending any § codes to out. Returns false when the
     * tag is not one this parser handles — the caller then keeps
     * it as literal text, as the original does for unknown tags
     * and stray closing tags.
     */
    private static boolean applyTag(String tag, ColorState state, StringBuilder out) {
        String name = tag.toLowerCase(Locale.ROOT);
        if (name.startsWith("/")) return closeTag(name.substring(1), state, out);
        // "light red" is "light_red", but only in small letters and with one space.
        if (tag.equals(name)) name = name.replaceFirst("^(dark|light) ", "$1_");
        // One that closes itself has nothing to format.
        boolean empty = name.endsWith("/");
        if (empty) name = name.substring(0, name.length() - 1);
        if (name.equals("reset") || name.equals("r")) {
            state.stack.clear();
            state.recompute();
            out.append('§').append('r');
            return true;
        }
        TagFrame frame = openTag(name);
        if (frame == null) return false;
        if (empty) return true;
        state.stack.add(frame);
        String color = state.color;
        Set<Character> styles = new LinkedHashSet<>(state.styles);
        state.apply(frame);
        if (styles.equals(state.styles) && java.util.Objects.equals(color, state.color)) return true;
        if (frame.color() != null) out.append(frame.color());
        else if (frame.on()) out.append('§').append(frame.style());
        else state.emitState(out);
        return true;
    }

    /** The color or the style that a tag opens, or null for any other tag. */
    private static TagFrame openTag(String tag) {
        int colon = tag.indexOf(':');
        String name = colon < 0 ? tag : tag.substring(0, colon);
        String argument = colon < 0 ? "" : tag.substring(colon + 1);
        if (name.equals("color") || name.equals("colour") || name.equals("c")) {
            String color = argument.startsWith("#") ? hexColor(argument) : COLORS.get(argument);
            return color == null ? null : new TagFrame(tag, color, ' ', true);
        }
        if (name.startsWith("#")) {
            String color = hexColor(name);
            return color == null ? null : new TagFrame(name.replaceFirst("^#+", "#"), color, ' ', true);
        }
        String color = COLORS.getOrDefault(name, SKRIPT_COLORS.get(name));
        if (color != null) return new TagFrame(tag, color, ' ', true);
        boolean not = name.startsWith("!");
        Character style = STYLE_TAGS.get(not ? name.substring(1) : name);
        return style == null ? null : new TagFrame(tag, null, style, !not && !argument.equals("false"));
    }

    /** #ff8800 as § codes; with fewer digits it is the number, so #f80 is 000f80 (probed). */
    private static String hexColor(String hex) {
        Matcher digits = HEX_TAG.matcher(hex);
        if (!digits.matches()) return null;
        String six = ("00000" + digits.group(1));
        six = six.substring(six.length() - 6);
        StringBuilder out = new StringBuilder("§x");
        for (char digit : six.toCharArray()) out.append('§').append(digit);
        return out.toString();
    }

    /** Close the last tag of this name and all that were opened in it; the formatting from before is back. */
    private static boolean closeTag(String name, ColorState state, StringBuilder out) {
        int at = -1;
        for (int j = state.stack.size() - 1; j >= 0 && at < 0; j--) {
            String open = state.stack.get(j).tag();
            if (open.equals(name) || open.startsWith(name + ":")) at = j;
        }
        if (at < 0) return false; // stray closing tag: literal text
        String color = state.color;
        Set<Character> styles = new LinkedHashSet<>(state.styles);
        state.stack.subList(at, state.stack.size()).clear();
        state.recompute();
        if (!java.util.Objects.equals(color, state.color) || !styles.equals(state.styles)) {
            state.emitState(out);
        }
        return true;
    }

    /** Drop the § codes at the very end of a text: they format no characters. */
    static String stripTrailingCodes(String s) {
        int end = s.length();
        while (end >= 2 && s.charAt(end - 2) == '§' && isCodeChar(s.charAt(end - 1))) end -= 2;
        if (end == s.length()) return s;
        return s.substring(0, end);
    }

    /** Remove every § formatting code (a § plus a valid code char, Bukkit's stripColor rule). */
    static String stripColors(String s) {
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '§' && i + 1 < s.length() && isCodeChar(s.charAt(i + 1))) {
                i++;
                continue;
            }
            out.append(c);
        }
        return out.toString();
    }

    /**
     * String form of a value inside script text. A missing value
     * renders as {@code <none>} — verified against the real Skript
     * 2.17.1 (an unset variable, a missing list entry and an empty
     * list all read "<none>" inside a string).
     */
    static String stringifyText(Object value) {
        return value == null ? "<none>" : stringify(value);
    }

    /**
     * What a value says of itself, or the name of its class when it
     * cannot: a plugin's mistake must not stop the script, or the save
     * of every other variable.
     */
    static String said(RuntimeValue value, Function<RuntimeValue, String> question) {
        try {
            String answer = question.apply(value);
            if (answer != null) return answer;
        } catch (RuntimeException | Error e) {
            // The class name tells the author whose value it is.
        }
        String name = value.getClass().getSimpleName();
        return name.isEmpty() ? value.getClass().getName() : name; // an anonymous class
    }

    /** String form of a value inside messages and variable indices. */
    static String stringify(Object value) {
        if (value == null) return "";
        if (value instanceof List<?> list) return joinList(list);
        if (value instanceof RuntimeValue runtime) return said(runtime, RuntimeValue::display);
        if (value instanceof Player p) return p.getName();
        // A player the server has never seen has no name, only a UUID.
        if (value instanceof OfflinePlayer op) {
            return op.getName() == null ? op.getUniqueId().toString() : op.getName();
        }
        if (value instanceof Block block) {
            // A block prints in Skript's own form (probed phase
            // 18): '<type>' at <center x>, <center y>, <center z>
            // in world '<name>'.
            return "'" + materialName(block.getType()) + "' at "
                    + formatNumber(block.getX() + 0.5) + ", "
                    + formatNumber(block.getY() + 0.5) + ", "
                    + formatNumber(block.getZ() + 0.5)
                    + " in world '" + block.getWorld().getName() + "'";
        }
        if (value instanceof SlotRef ref) {
            // A drag slot value prints as the item currently in
            // the slot (phase 28, probed: empty slots print
            // "0 airs").
            ItemStack stack = ref.index >= 0 && ref.index < ref.inventory.getSize()
                    ? ref.inventory.getItem(ref.index)
                    : null;
            return stringify(stack == null ? new ItemStack(Material.AIR, 0) : stack);
        }
        if (value instanceof ItemStack stack) {
            // An item prints as its type name — pluralized with
            // its amount above 1 ("3 diamond swords"), or "0 "
            // plus the plural at amount 0 ("0 airs", phase 28) —
            // plus " named <name>" when it carries a custom name
            // (phase 17; probed against the real Skript 2.17.1).
            // Lore never prints.
            String base = stack.getAmount() == 1
                    ? materialName(stack.getType())
                    : formatNumber(stack.getAmount()) + " " + pluralize(materialName(stack.getType()));
            String name = displayNameOf(stack);
            return name == null ? base : base + " named " + name;
        }
        if (value instanceof Inventory inv) {
            // Whose it is (probed); the title is read through nameOf.
            return "inventory of " + holderText(inv);
        }
        if (value instanceof BossBar bar) {
            String key = bar instanceof KeyedBossBar keyed ? " with id '" + keyed.getKey() + "'" : "";
            String title = bar.getTitle().isEmpty() ? "" : " titled '" + bar.getTitle() + "'";
            return "boss bar" + key + title;
        }
        if (value instanceof Entity entity) return typeNameOf(entity);
        if (value instanceof World w) return w.getName();
        if (value instanceof Timespan t) return t.toString();
        if (value instanceof SkriptDate d) return d.toString();
        if (value instanceof Number n && isIntegralNumber(n)) {
            // An integral-typed value prints as its exact digits,
            // as Skript prints a long: formatNumber would switch
            // to Double.toString (scientific) at 1e15 and lose the
            // exact form floor/ceil produce at the extremes
            // (floor(1e19) is 9223372036854775807, phase 29). Below
            // 1e15 this is identical to formatNumber's output.
            return n.toString();
        }
        if (value instanceof Number n) return formatNumber(n.doubleValue());
        if (value instanceof Boolean b) return b.toString();
        if (value instanceof Location l) {
            // A location prints in Skript's own form (probed
            // phase 18): "x: <x>, y: <y>, z: <z>, yaw: <yaw>,
            // pitch: <pitch> in '<world>'". A worldless one
            // drops the "in '<world>'" part (probed, issue #283).
            String head = "x: " + formatNumber(l.getX())
                    + ", y: " + formatNumber(l.getY())
                    + ", z: " + formatNumber(l.getZ())
                    + ", yaw: " + formatAngle(l.getYaw())
                    + ", pitch: " + formatAngle(l.getPitch());
            return l.getWorld() == null ? head : head + " in '" + l.getWorld().getName() + "'";
        }
        return String.valueOf(value);
    }

    /** The original also prints a level look down or up as "-0" (probed with a chest). */
    private static String formatAngle(float angle) {
        return angle == 0 && 1 / angle < 0 ? "-0" : formatNumber(angle);
    }

    /** A player, an entity, a block with its place, or nothing for an inventory that a script made. */
    private static String holderText(Inventory inv) {
        InventoryHolder holder = inv.getHolder(false);
        if (holder instanceof Entity) return stringify(holder);
        Location at = inv.getLocation();
        // A worldless location has no block to name (and
        // getBlock() would throw on its null world).
        return stringifyText(at == null || at.getWorld() == null ? null : at.getBlock());
    }

    /**
     * A number's script-visible text form. Integral values
     * below 1e15 print bare; everything else is rounded to two
     * decimals (half-up, as java.util.Formatter's "%.2f" does on
     * the shortest decimal digits) with trailing zeros and a
     * trailing dot stripped — probed against Skript 2.17.1:
     * 5 / 3 prints "1.67", 0.1 + 0.2 prints "0.3", 1.005
     * prints "1.01", while Infinity and NaN print as-is.
     * Integral values at or beyond 1e15 have all their digits, too:
     * the shortest ones that are the number, then zeros.
     */
    static String formatNumber(double d) {
        // Skript writes the sign of a negative zero (probed).
        if (d == 0 && 1 / d < 0) return "-0";
        if (Double.isFinite(d) && d == Math.rint(d) && Math.abs(d) < 1e15) {
            return Long.toString((long) d);
        }
        if (Double.isFinite(d) && d == Math.rint(d)) {
            return new java.math.BigDecimal(Double.toString(d)).toPlainString();
        }
        String formatted = String.format(java.util.Locale.ROOT, "%.2f", d);
        if (formatted.indexOf('.') >= 0) {
            int end = formatted.length();
            while (end > 0 && formatted.charAt(end - 1) == '0') {
                end--;
            }
            if (end > 0 && formatted.charAt(end - 1) == '.') {
                end--;
            }
            formatted = formatted.substring(0, end);
        }
        return formatted;
    }

    /**
     * Skript's list text form, verified against the real Skript
     * 2.17.1: one value reads as itself, two read "a and b", and
     * longer lists read "a, b and c" (comma-separated, "and"
     * before the last). An empty list never reaches here — it has
     * no value and renders as a missing value instead.
     */
    private static String joinList(List<?> values) {
        List<String> parts = new ArrayList<>();
        for (Object v : values) parts.add(stringify(v));
        if (parts.isEmpty()) return "";
        if (parts.size() == 1) return parts.get(0);
        if (parts.size() == 2) return parts.get(0) + " and " + parts.get(1);
        return String.join(", ", parts.subList(0, parts.size() - 1))
                + " and " + parts.get(parts.size() - 1);
    }

    // ------------------------------------------------------------------
    // Items and inventories (phase 17)
    // ------------------------------------------------------------------

    /** Legacy-section serializer bridging this engine's §-coded strings and Bukkit components. */
    static final LegacyComponentSerializer LEGACY = LegacyComponentSerializer.legacySection();

    /**
     * The plural of a Skript material name for item printing
     * ("diamond sword" -> "diamond swords" above amount 1). An
     * approximation of Skript's alias tables with the regular
     * English rules on the last word; verified for the forms the
     * behavior tests print.
     */
    private static String pluralize(String typeName) {
        int split = typeName.lastIndexOf(' ');
        String head = split < 0 ? "" : typeName.substring(0, split + 1);
        String last = split < 0 ? typeName : typeName.substring(split + 1);
        String plural;
        if (last.endsWith("s") || last.endsWith("x") || last.endsWith("z")
                || last.endsWith("ch") || last.endsWith("sh")) {
            plural = last + "es";
        } else if (last.endsWith("y") && last.length() > 1
                && "aeiou".indexOf(last.charAt(last.length() - 2)) < 0) {
            plural = last.substring(0, last.length() - 1) + "ies";
        } else {
            plural = last + "s";
        }
        return head + plural;
    }
}
