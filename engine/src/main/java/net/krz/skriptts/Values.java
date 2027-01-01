package net.krz.skriptts;

import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.OfflinePlayer;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.block.BlockFace;
import org.bukkit.boss.BossBar;
import org.bukkit.entity.Entity;
import org.bukkit.entity.EntityType;
import org.bukkit.entity.Player;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.ItemStack;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static net.krz.skriptts.Items.*;

/** Values and IR nodes: reading, comparing, naming and combining them. Shared by the features. */
final class Values {

    private Values() {
    }

    /**
     * The value of a multi-value result used in a single-value
     * position: the element when there is exactly one, no value
     * otherwise (verified against the real Skript for function
     * results assigned to scalar variables).
     */
    static Object scalarValue(Object value) {
        if (value instanceof List<?> l) {
            return l.size() == 1 ? l.get(0) : null;
        }
        return value;
    }

    /** Append a value to a list of values, spreading lists (a missing value contributes nothing). */
    static void spreadInto(List<Object> out, Object value) {
        if (value == null) return;
        if (value instanceof List<?> l) out.addAll(l);
        else out.add(value);
    }

    /** A float as the number that is written the same way: 12.3f is 12.3, which a script can compare with. */
    static double exact(float value) {
        return Double.parseDouble(Float.toString(value));
    }

    /**
     * Skript's compare equality, as verified against the real
     * Skript 2.17.1: a missing value (null) is never equal to
     * anything, not even to another missing value; numbers compare
     * numerically, see {@link #compareNumbers}; texts compare
     * case-insensitively; a connected player equals their name, and
     * an entity or a block the place where it is; other values of different
     * types are never equal (a number is not equal to its text
     * form); anything else compares by identity/equality of the
     * underlying object (players, worlds, locations, booleans). A
     * list equals the same values in the same order, and also a
     * value that every one of its entries equals.
     * Inequality is the exact boolean negation of this, so an
     * incomparable pair is "not equal" — matching Skript's negated
     * compare patterns.
     */
    static boolean valuesEqual(Object a, Object b) {
        if (a == null || b == null) return false;
        if (a instanceof List<?> || b instanceof List<?>) {
            // An empty list is no value: it equals nothing, not
            // even another empty list (issue #235).
            if (a instanceof List<?> la && la.isEmpty() || b instanceof List<?> lb && lb.isEmpty()) return false;
            if (a instanceof List<?> la && b instanceof List<?> lb && la.size() == lb.size()) {
                boolean same = true;
                for (int i = 0; same && i < la.size(); i++) same = valuesEqual(la.get(i), lb.get(i));
                if (same) return true;
            }
            return forAll(a, b, Values::valuesEqual);
        }
        // A timespan equals only another timespan with the
        // same millisecond count (eternity equals eternity);
        // it never equals a number or a text (probed).
        if (a instanceof Timespan || b instanceof Timespan) {
            return a instanceof Timespan ta && b instanceof Timespan tb && ta.equals(tb);
        }
        // A date equals only another date at the exact same
        // millisecond (feedback C3, probed).
        if (a instanceof SkriptDate || b instanceof SkriptDate) {
            return a instanceof SkriptDate da && b instanceof SkriptDate db && da.epochMs == db.epochMs;
        }
        if (a instanceof Number na && b instanceof Number nb) {
            return compareNumbers(na.doubleValue(), nb.doubleValue()) == 0;
        }
        if (a instanceof String sa && b instanceof String sb) {
            if (sa.equalsIgnoreCase(sb)) return true;
            // A formatted text equals one that would look the same when
            // shown; two texts as written do not (probed).
            return (Texts.isFormatted(sa) || Texts.isFormatted(sb))
                    && Texts.colorize(sa).equalsIgnoreCase(Texts.colorize(sb));
        }
        if (a instanceof Player p && b instanceof String s && p.getName().equalsIgnoreCase(s)) return true;
        if (a instanceof String s && b instanceof Player p && p.getName().equalsIgnoreCase(s)) return true;
        if (a instanceof Location l && (b instanceof Entity || b instanceof Block)) return l.equals(asLocation(b));
        if (b instanceof Location l && (a instanceof Entity || a instanceof Block)) return l.equals(asLocation(a));
        // Blocks and items compare by type against the subset's
        // text-form item literals ("dirt", "grass block" — the
        // `item` expression evaluates to its name as a String):
        // `type of event-block is dirt` goes through typeOf, but a
        // direct `event-item is dirt` must agree with Skript too.
        String aType = typeNameOf(a);
        String bType = typeNameOf(b);
        if (aType != null && b instanceof String sb) return aType.equalsIgnoreCase(sb) || isEntityNamed(a, sb);
        if (bType != null && a instanceof String sa) {
            // The right side is what the left one must have: one
            // without a name is not equal to one that has a name.
            if (b instanceof ItemStack ib) return bType.equalsIgnoreCase(sa) && isPlainItem(ib);
            return bType.equalsIgnoreCase(sa) || isEntityNamed(b, sa);
        }
        if (a instanceof Block ba && b instanceof Block bb) {
            return ba.getType() == bb.getType()
                    && ba.getX() == bb.getX() && ba.getY() == bb.getY() && ba.getZ() == bb.getZ()
                    && ba.getWorld().equals(bb.getWorld());
        }
        // A block is one plain item of its kind (probed).
        if (a instanceof Block ba && b instanceof ItemStack ib) {
            return ba.getType() == ib.getType() && (ib.getType().isAir() || isPlainItem(ib));
        }
        if (a instanceof ItemStack ia && b instanceof Block bb) {
            return ia.getType() == bb.getType() && ia.getAmount() == 1;
        }
        if (a instanceof ItemStack ia && b instanceof ItemStack ib) {
            // Type + amount, plus the directional meta match
            // (metaCompatible: the right stack is the pattern).
            return ia.getType() == ib.getType() && ia.getAmount() == ib.getAmount()
                    && metaCompatible(ia, ib);
        }
        // The same person, connected or not (measured on Skript 2.17.1).
        if (a instanceof OfflinePlayer pa && b instanceof OfflinePlayer pb) {
            return pa.getUniqueId().equals(pb.getUniqueId());
        }
        if (a.getClass() != b.getClass()) return false;
        return a.equals(b);
    }

    /**
     * Whether a comparison holds for each value of the one side with each of the other.
     * An empty list on either side holds for nothing (an empty list
     * is no value; without this the vacuous truth would pass every
     * comparison, issue #235).
     */
    static boolean forAll(Object a, Object b, java.util.function.BiPredicate<Object, Object> holds) {
        if (a instanceof List<?> la && la.isEmpty() || b instanceof List<?> lb && lb.isEmpty()) return false;
        for (Object x : a instanceof List<?> l ? l : java.util.Collections.singletonList(a)) {
            for (Object y : b instanceof List<?> l ? l : java.util.Collections.singletonList(b)) {
                if (!holds.test(x, y)) return false;
            }
        }
        return true;
    }

    /**
     * The original's order of two numbers: closer than 1e-10 they
     * are equal, so 0.1 + 0.2 is 0.3. NaN equals itself and is less
     * than every other number, which in turn is less than NaN. All
     * probed.
     */
    static int compareNumbers(double x, double y) {
        if (x == y || Double.isNaN(x) && Double.isNaN(y) || Math.abs(x - y) < 1e-10) return 0;
        return x > y ? 1 : -1;
    }

    /**
     * The Skript type name of a gameplay value, or null when the
     * value has no type name in this subset: a block or an item
     * reads as its material ("grass block", "dirt"), an entity as
     * its kind ("zombie"; players read "player"). Type names are
     * the lowercase, space-separated form Skript prints and its
     * item literals use.
     */
    static String typeNameOf(Object value) {
        if (value instanceof Block block) return materialName(block.getType());
        if (value instanceof ItemStack stack) return materialName(stack.getType());
        if (value instanceof Inventory inv) {
            // Skript names inventory types ("chest inventory" for
            // a virtual chest GUI, "player inventory", ...).
            return switch (inv.getType()) {
                case CHEST -> "chest inventory";
                case PLAYER -> "player inventory";
                case CRAFTING -> "crafting table inventory";
                case ENCHANTING -> "enchanting table inventory";
                case BREWING -> "brewing stand inventory";
                case CARTOGRAPHY -> "cartography table inventory";
                default -> inv.getType().name().toLowerCase(Locale.ROOT).replace('_', ' ') + " inventory";
            };
        }
        if (value instanceof Player) return "player";
        if (value instanceof OfflinePlayer) return "offline player";
        if (value instanceof BossBar) return "boss bar";
        if (value instanceof Entity entity) return SKRIPT_ENTITY_NAMES.getOrDefault(entity.getType(), bukkitName(entity));
        if (value instanceof Timespan) return "timespan";
        if (value instanceof SkriptDate) return "date";
        if (value instanceof Number) return "number";
        if (value instanceof String) return "text";
        if (value instanceof Boolean) return "boolean";
        if (value instanceof Location) return "location";
        if (value instanceof World) return "world";
        return null;
    }

    /**
     * The kinds that Skript does not call by their Bukkit name.
     * Every other kind was compared and has the same name; age,
     * color, profession and the like never change it. All probed
     * with /summon on Skript 2.17.1.
     */
    private static final Map<EntityType, String> SKRIPT_ENTITY_NAMES = Map.ofEntries(
            Map.entry(EntityType.BLOCK_DISPLAY, "display"),
            Map.entry(EntityType.ITEM_DISPLAY, "display"),
            Map.entry(EntityType.TEXT_DISPLAY, "display"),
            Map.entry(EntityType.CHEST_MINECART, "minecart"),
            Map.entry(EntityType.COMMAND_BLOCK_MINECART, "minecart"),
            Map.entry(EntityType.FURNACE_MINECART, "minecart"),
            Map.entry(EntityType.HOPPER_MINECART, "minecart"),
            Map.entry(EntityType.SPAWNER_MINECART, "minecart"),
            Map.entry(EntityType.TNT_MINECART, "minecart"),
            Map.entry(EntityType.END_CRYSTAL, "ender crystal"),
            Map.entry(EntityType.EXPERIENCE_BOTTLE, "bottle of enchanting"),
            Map.entry(EntityType.EYE_OF_ENDER, "ender eye"),
            Map.entry(EntityType.FIREBALL, "large fireball"),
            Map.entry(EntityType.FISHING_BOBBER, "fish hook"),
            Map.entry(EntityType.ITEM, "dropped item"),
            Map.entry(EntityType.LEASH_KNOT, "leash hitch"),
            Map.entry(EntityType.LINGERING_POTION, "thrown potion"),
            Map.entry(EntityType.SPLASH_POTION, "thrown potion"),
            Map.entry(EntityType.PUFFERFISH, "puffer fish"),
            Map.entry(EntityType.TNT, "TNT"),
            Map.entry(EntityType.TRADER_LLAMA, "llama"),
            Map.entry(EntityType.ZOMBIE_HORSE, "undead horse"),
            Map.entry(EntityType.ZOMBIFIED_PIGLIN, "zombie pigmans"));

    /**
     * Whether an entity goes by a name in a comparison or an event
     * filter: that of its type, or its own, so a trader llama is a
     * "llama" and a "trader llama", and a text display is a
     * "display" and a "text display" (probed).
     */
    static boolean isEntityNamed(Object value, String name) {
        return value instanceof Entity entity
                && (name.equalsIgnoreCase(typeNameOf(entity))
                        || name.equalsIgnoreCase(bukkitName(entity))
                        || entity.getType() == EntityType.ZOMBIFIED_PIGLIN && name.equalsIgnoreCase("zombie pigman"));
    }

    /**
     * The type that a name written with item() means, as typeNameOf
     * gives it: a few kinds may be written in two ways, and a type
     * equals both (probed), while a trader llama's is only "llama".
     */
    static String writtenTypeName(String name) {
        // An item's name as well, so it stays "pufferfish" until it is compared with a type.
        return name.trim().equalsIgnoreCase("pufferfish") ? "puffer fish" : writtenItemName(name);
    }

    /**
     * The value of a name written with item(): of the kinds that may be
     * written in two ways it is the type, whose name is the same for
     * both, also when it is kept in a variable (probed).
     */
    static String writtenItemName(String name) {
        return switch (name.trim().toLowerCase(Locale.ROOT)) {
            case "eye of ender" -> "ender eye";
            case "zombie horse" -> "undead horse";
            case "zombified piglin", "zombie pigman" -> "zombie pigmans";
            default -> name;
        };
    }

    /** The kind that Skript spawns for one of its own names (probed), or null for any other name. */
    static EntityType skriptEntityType(String name) {
        return switch (name.trim().toLowerCase(Locale.ROOT)) {
            case "bottle of enchanting" -> EntityType.EXPERIENCE_BOTTLE;
            case "ender crystal" -> EntityType.END_CRYSTAL;
            case "ender eye" -> EntityType.EYE_OF_ENDER;
            case "large fireball" -> EntityType.FIREBALL;
            case "leash hitch" -> EntityType.LEASH_KNOT;
            case "puffer fish" -> EntityType.PUFFERFISH;
            case "thrown potion" -> EntityType.SPLASH_POTION;
            case "undead horse" -> EntityType.ZOMBIE_HORSE;
            case "zombie pigman" -> EntityType.ZOMBIFIED_PIGLIN;
            default -> null;
        };
    }

    private static String bukkitName(Entity entity) {
        return entity.getType().name().toLowerCase(Locale.ROOT).replace('_', ' ');
    }

    /** A Bukkit material in Skript's printed form: GRASS_BLOCK -> "grass block". */
    static String materialName(Material material) {
        return material.name().toLowerCase(Locale.ROOT).replace('_', ' ');
    }

    /**
     * The ordering of two values, or null when neither is greater
     * than the other and they are not equal either. Only numbers,
     * timespans and dates have an order in Skript, but equal values
     * of any kind are also "greater than or equal" (probed).
     */
    static Integer relation(Object a, Object b) {
        // Two timespans relate by their millisecond counts
        // (eternity greatest); a timespan against anything
        // else is incomparable (probed: ordering against a
        // mismatched type is false).
        if (a instanceof Timespan ta && b instanceof Timespan tb) return ta.compareTo(tb);
        if (a instanceof Timespan || b instanceof Timespan) return null;
        // Two dates order by their epoch milliseconds (feedback
        // C3, probed); a date against anything else is
        // incomparable.
        if (a instanceof SkriptDate da && b instanceof SkriptDate db) return da.compareTo(db);
        if (a instanceof SkriptDate || b instanceof SkriptDate) return null;
        if (a instanceof Number na && b instanceof Number nb) {
            return compareNumbers(na.doubleValue(), nb.doubleValue());
        }
        return valuesEqual(a, b) ? 0 : null;
    }

    /**
     * A product. Skript multiplies whole numbers as such, and those have
     * no negative zero: 0 * -1 is 0, and 0 * -1.5 is -0 (probed).
     */
    private static double product(double x, double y) {
        double product = x * y;
        return product == 0 && isWhole(x) && isWhole(y) ? 0.0 : product;
    }

    private static boolean isWhole(double d) {
        return d == Math.rint(d) && !(d == 0 && 1 / d < 0);
    }

    /**
     * Binary arithmetic with Skript's semantics, as verified
     * against the real Skript 2.17.1: both operands must be
     * numbers, except that "+" over two texts concatenates them;
     * every other type combination (mixed text/number included)
     * yields no value. Division is real division and follows Java
     * doubles at zero (1/0 is Infinity, 0/0 is NaN). The remainder
     * is Skript's mod(): the mathematical modulo whose result
     * takes the divisor's sign — mod(-1, 10) is 9 — and NaN for a
     * zero divisor.
     *
     * <p>A MISSING operand is not a wrong-typed one (phase-13
     * probes): for the four infix operators, a missing operand
     * with a number on the other side counts as 0 — unset + 100
     * is 100, unset * 2 is 0, 5 / unset is Infinity. With a text
     * or boolean partner, or with both sides missing, the result
     * has no value. mod() does not substitute: a missing operand
     * makes it valueless.
     *
     * <p>Timespan operands (phase 23) delegate to
     * {@link #evalTimespanArith} before any of the above.
     */
    static Object evalArith(String op, Object a, Object b) {
        // Dates (feedback C3, probed): a date plus or minus a
        // timespan is the shifted date; every other pairing that
        // involves a date — a timespan plus a date, a date minus
        // a date, a date with a number, nothing plus a date — has
        // no value. Plus or minus a missing value it stays as it is.
        if (a instanceof SkriptDate || b instanceof SkriptDate) {
            if ("+".equals(op) && a instanceof SkriptDate da && b instanceof Timespan tb) {
                return da.plus(tb);
            }
            if ("-".equals(op) && a instanceof SkriptDate da && b instanceof Timespan tb) {
                return da.minus(tb);
            }
            if (b == null && ("+".equals(op) || "-".equals(op))) return a;
            return null;
        }
        if (a instanceof Timespan || b instanceof Timespan) {
            return evalTimespanArith(op, a, b);
        }
        if (!"mod".equals(op)) {
            if (a == null && b instanceof Number) a = 0.0;
            else if (b == null && a instanceof Number) b = 0.0;
        }
        if ("+".equals(op) && a instanceof String sa && b instanceof String sb) {
            return sa + sb;
        }
        if (!(a instanceof Number na) || !(b instanceof Number nb)) return null;
        double x = na.doubleValue(), y = nb.doubleValue();
        return switch (op) {
            case "+" -> x + y;
            case "-" -> x - y;
            case "*" -> product(x, y);
            case "/" -> x / y;
            // For -2 and 1/3 this is 1/3 and not 0, as in Skript (probed).
            case "mod" -> (x % y + y) % y;
            default -> null;
        };
    }

    /**
     * Arithmetic involving a timespan (phase 23), as probed
     * against the real Skript 2.17.1: a missing operand counts as
     * the number zero for multiplication and as Timespan.ZERO for
     * addition, subtraction and division; two missing operands
     * produce no value. mod() produces no value when a timespan
     * is involved. Addition and subtraction require two
     * timespans; multiplication requires one timespan and one
     * number; dividing two timespans produces their numeric
     * ratio, dividing a timespan by a number produces a
     * timespan, and dividing a number by a timespan produces no
     * value. Negative or NaN factors and divisors likewise
     * produce no value (inside Timespan.times / dividedBy).
     */
    private static Object evalTimespanArith(String op, Object a, Object b) {
        if (op == null || "mod".equals(op) || (a == null && b == null)) {
            return null;
        }

        if (a == null) {
            a = "*".equals(op) ? 0.0 : Timespan.ZERO;
        } else if (b == null) {
            b = "*".equals(op) ? 0.0 : Timespan.ZERO;
        }

        return switch (op) {
            case "+" -> {
                if (a instanceof Timespan ta && b instanceof Timespan tb) {
                    yield ta.plus(tb);
                }
                yield null;
            }
            case "-" -> {
                if (a instanceof Timespan ta && b instanceof Timespan tb) {
                    yield ta.minus(tb);
                }
                yield null;
            }
            case "*" -> {
                if (a instanceof Timespan ta && b instanceof Number nb) {
                    yield ta.times(nb.doubleValue());
                }
                if (a instanceof Number na && b instanceof Timespan tb) {
                    yield tb.times(na.doubleValue());
                }
                yield null;
            }
            case "/" -> {
                if (a instanceof Timespan ta && b instanceof Timespan tb) {
                    yield Double.valueOf(ta.ratio(tb));
                }
                if (a instanceof Timespan ta && b instanceof Number nb) {
                    yield ta.dividedBy(nb.doubleValue());
                }
                yield null;
            }
            default -> null;
        };
    }

    /**
     * A value where a location is expected: a location itself, a
     * block's center, an entity's position, or where a player who
     * is offline left (null when the server never saw them).
     * Anything else yields null. The original converts the same
     * way for every location, target or operand alike (probed).
     */
    static Location asLocation(Object value) {
        if (value instanceof Location l) return l;
        if (value instanceof Block b) return blockCenter(b);
        if (value instanceof Entity e) return e.getLocation();
        if (value instanceof OfflinePlayer op) return op.getLocation();
        return null;
    }

    /** The center of a block, looking where the block faces, or south when it faces nowhere (probed). */
    private static Location blockCenter(Block block) {
        Location center = block.getLocation().add(0.5, 0.5, 0.5);
        if (!(block.getBlockData() instanceof org.bukkit.block.data.Directional d)) return center;
        BlockFace facing = d.getFacing();
        center.setYaw(switch (facing) {
            case NORTH -> -180;
            case SOUTH -> 0;
            case WEST -> 90;
            default -> -90;
        });
        center.setPitch(-90f * facing.getModY());
        return center;
    }

    // ------------------------------------------------------------------
    // IR node access helpers (nodes are Json DOM maps)
    // ------------------------------------------------------------------

    static String kind(Map<String, Object> node) {
        Object k = node.get("kind");
        return k instanceof String s ? s : "";
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> node(Object value) {
        return (Map<String, Object>) value;
    }

    @SuppressWarnings("unchecked")
    static List<Object> list(Object value) {
        return value instanceof List ? (List<Object>) value : List.of();
    }

    static String str(Object value) {
        return value instanceof String s ? s : null;
    }

    static double num(Object value) {
        return value instanceof Number n ? n.doubleValue() : 0.0;
    }

    /** The players a value holds: one player, or every player in a list. */
    static List<Player> playersOf(Object value) {
        List<Player> players = new ArrayList<>();
        if (value instanceof Player p) players.add(p);
        if (value instanceof List<?> values) {
            for (Object v : values) if (v instanceof Player p) players.add(p);
        }
        return players;
    }
}
