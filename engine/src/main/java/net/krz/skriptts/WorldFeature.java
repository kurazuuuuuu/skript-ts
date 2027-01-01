package net.krz.skriptts;

import org.bukkit.Bukkit;
import org.bukkit.GameRule;
import org.bukkit.GameRules;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.entity.Entity;
import org.bukkit.util.Vector;

import java.util.List;

import static net.krz.skriptts.Values.*;

/** World: the handlers of its node kinds, and what only they use. */
final class WorldFeature extends Feature {
    WorldFeature(Engine engine) {
        super(engine);
    }

    /** The game rule with a command name ("advance_time", "doDaylightCycle"), or null. */
    @SuppressWarnings("unchecked")
    private static GameRule<Object> gameRuleByName(String name) {
        if (name == null) return null;
        for (Class<?> constants : List.of(GameRules.class, GameRule.class)) {
            for (java.lang.reflect.Field field : constants.getFields()) {
                if (field.getType() == GameRule.class) {
                    GameRule<?> rule;
                    try {
                        rule = (GameRule<?>) field.get(null);
                    } catch (IllegalAccessException e) {
                        continue;
                    }
                    if (sameRuleName(name, rule.getName()) || sameRuleName(name, rule.getKey().getKey())
                            || sameRuleName(name, field.getName())) {
                        return (GameRule<Object>) rule;
                    }
                }
            }
        }
        return null;
    }

    // The legacy rules (the GameRule class's own constants) do not always
    // read back through the typed API on this Paper build; the string form
    // by command name still does. Deprecated-for-removal, pinned 1.21.11.
    @SuppressWarnings("removal")
    private static Object gameRuleStringValue(World world, String name) {
        String value = name == null ? null : world.getGameRuleValue(name);
        if ("true".equals(value)) return Boolean.TRUE;
        if ("false".equals(value)) return Boolean.FALSE;
        if (value == null) return null;
        try {
            return (double) Long.parseLong(value.trim());
        } catch (RuntimeException e) {
            return value;
        }
    }

    @SuppressWarnings("removal")
    private static void setGameRuleStringValue(World world, String name, String value) {
        try {
            if (name != null) world.setGameRuleValue(name, value);
        } catch (RuntimeException e) {
            // As in setGameRule: a rejected value changes nothing.
        }
    }

    /**
     * Command names, registry keys and constant names differ only in case,
     * underscores and namespace ("maxEntityCramming", "max_entity_cramming",
     * "minecraft:max_entity_cramming", MAX_ENTITY_CRAMMING).
     */
    private static boolean sameRuleName(String a, String b) {
        String left = a.replaceAll("[^A-Za-z0-9]", "");
        String right = b.replaceAll("[^A-Za-z0-9]", "");
        String path = b.substring(b.lastIndexOf(':') + 1).replaceAll("[^A-Za-z0-9]", "");
        return left.equalsIgnoreCase(right) || left.equalsIgnoreCase(path);
    }

    @SuppressWarnings("unchecked")
    private static <T> void setGameRule(World world, GameRule<T> rule, Object value) {
        try {
            world.setGameRule(rule, (T) value);
        } catch (RuntimeException e) {
            // The server rejects a value outside the rule's own range:
            // the rule stays as it was, and the trigger goes on.
        }
    }

    /** The world a game-rule node names: its expression, or the main world when it has none. */
    private World gameRuleWorld(Object worldNode, Engine.Ctx ctx) {
        if (worldNode == null) {
            List<World> worlds = Bukkit.getWorlds();
            return worlds.isEmpty() ? null : worlds.get(0);
        }
        return evalExpr(node(worldNode), ctx) instanceof World w ? w : null;
    }

    @Override
    void register(Kinds on) {
        on.statement("teleport", (stmt, ctx, cont) -> {
            Object target = evalExpr(node(stmt.get("target")), ctx);
            Location l = asLocation(evalExpr(node(stmt.get("location")), ctx));
            // A worldless location goes nowhere (there is no
            // world to arrive in; probed locations keep one).
            if (target instanceof Entity e && l != null && l.getWorld() != null) {
                e.teleport(l);
            }
            cont.run();
        });
        on.expression("gameRuleOf", (expr, ctx) -> {
            World world = gameRuleWorld(expr.get("world"), ctx);
            String name = str(expr.get("name"));
            GameRule<?> rule = gameRuleByName(name);
            if (world == null || rule == null) return null;
            Object value = world.getGameRuleValue(rule);
            if (value == null) {
                value = gameRuleStringValue(world, name);
                if (value == null) value = gameRuleStringValue(world, rule.getKey().getKey());
            }
            return value instanceof Number n ? (double) n.doubleValue() : value;
        });
        on.statement("setGameRule", (stmt, ctx, cont) -> {
            World world = gameRuleWorld(stmt.get("world"), ctx);
            String name = str(stmt.get("name"));
            GameRule<?> rule = gameRuleByName(name);
            Object value = evalExpr(node(stmt.get("value")), ctx);
            if (world != null && rule != null) {
                Object typed = null;
                if (value instanceof Boolean b && world.getGameRuleDefault(rule) instanceof Boolean) {
                    typed = b;
                } else if (value instanceof Number n && world.getGameRuleDefault(rule) instanceof Integer) {
                    double d = n.doubleValue();
                    if (Double.isFinite(d) && d >= Integer.MIN_VALUE && d <= Integer.MAX_VALUE) typed = n.intValue();
                } else if (value instanceof String s && world.getGameRuleDefault(rule) instanceof String) {
                    typed = s;
                }
                if (typed != null) {
                    setGameRule(world, rule, typed);
                    if (!typed.equals(world.getGameRuleValue(rule))) {
                        setGameRuleStringValue(world, rule.getKey().getKey(), String.valueOf(typed));
                    }
                }
            }
            cont.run();
        });
        on.statement("setBlock", (stmt, ctx, cont) -> {
            // Write an item value's material at a location
            // (phase 18). An air item clears the block; a
            // value with no material leaves it standing.
            Location l = asLocation(evalExpr(node(stmt.get("location")), ctx));
            if (l != null && l.getWorld() != null) {
                Material mat = engine.materialOf(evalExpr(node(stmt.get("item")), ctx));
                if (mat != null) {
                    Block block = l.getBlock();
                    Blocks.emptyBefore(mat, block);
                    block.setType(mat);
                }
            }
            cont.run();
        });
        on.statement("setWorldTime", (stmt, ctx, cont) -> {
            // The value is a clock text ("13:00"), from a
            // clockTime literal or a variable carrying one;
            // anything else leaves the clock alone.
            Object w = evalExpr(node(stmt.get("world")), ctx);
            Object v = evalExpr(node(stmt.get("value")), ctx);
            if (w instanceof World world && v instanceof String s) {
                Long ticks = clockTicks(s);
                if (ticks != null) world.setTime(ticks);
            }
            cont.run();
        });
        on.statement("setWorldWeather", (stmt, ctx, cont) -> {
            Object w = evalExpr(node(stmt.get("world")), ctx);
            if (w instanceof World world) {
                switch (str(stmt.get("name"))) {
                    case "clear" -> {
                        world.setThundering(false);
                        world.setStorm(false);
                    }
                    case "rain" -> {
                        world.setThundering(false);
                        world.setStorm(true);
                    }
                    case "thunder" -> {
                        world.setStorm(true);
                        world.setThundering(true);
                    }
                    default -> logger.warning("skript-ts: unknown weather '" + stmt.get("name") + "'");
                }
            }
            cont.run();
        });
        on.expression("locationOf", (expr, ctx) -> asLocation(evalExpr(node(expr.get("target")), ctx)));
        on.expression("blockAt", (expr, ctx) -> {
            Location l = asLocation(evalExpr(node(expr.get("location")), ctx));
            return l != null && l.getWorld() != null ? l.getBlock() : null;
        });
        on.expression("locationAt", (expr, ctx) -> {
            Object x = evalExpr(node(expr.get("x")), ctx);
            Object y = evalExpr(node(expr.get("y")), ctx);
            Object z = evalExpr(node(expr.get("z")), ctx);
            if (!(x instanceof Number nx) || !(y instanceof Number ny) || !(z instanceof Number nz)) {
                return null;
            }
            World w;
            if (expr.get("world") != null) {
                Object wv = evalExpr(node(expr.get("world")), ctx);
                // A world argument with no value, or a name with
                // no such world, keeps the location worldless, as
                // in Skript (probed, issue #249): it is no
                // location's world, and reads like one to
                // worldOf() and biomeOf(). Only the omitted
                // three-argument form builds in the main world.
                w = wv instanceof World worldValue ? worldValue : null;
            } else {
                w = mainWorld();
                if (w == null) return null;
            }
            float yaw = 0;
            float pitch = 0;
            // A yaw or pitch with no value (or not a number)
            // makes the whole location valueless here. Skript
            // instead fails with an error and stops the trigger
            // (probed, issue #249); the difference is documented
            // in docs/reference/facing.md.
            if (expr.get("yaw") != null) {
                if (!(evalExpr(node(expr.get("yaw")), ctx) instanceof Number nyaw)) return null;
                yaw = nyaw.floatValue();
            }
            if (expr.get("pitch") != null) {
                if (!(evalExpr(node(expr.get("pitch")), ctx) instanceof Number npitch)) return null;
                pitch = npitch.floatValue();
            }
            return new Location(w, nx.doubleValue(), ny.doubleValue(), nz.doubleValue(), yaw, pitch);
        });
        on.expression(List.of("xOf", "yOf", "zOf"), (expr, ctx) -> {
            Location l = asLocation(evalExpr(node(expr.get("target")), ctx));
            if (l == null) return null;
            return switch (kind(expr)) {
                case "xOf" -> l.getX();
                case "yOf" -> l.getY();
                default -> l.getZ();
            };
        });
        on.expression("yawOf", (expr, ctx) -> {
            Location l = asLocation(evalExpr(node(expr.get("target")), ctx));
            if (l == null) return null;
            float yaw = l.getYaw() % 360;
            return exact(yaw < 0 ? yaw + 360 : yaw);
        });
        on.expression("pitchOf", (expr, ctx) -> {
            Location l = asLocation(evalExpr(node(expr.get("target")), ctx));
            return l == null ? null : exact(l.getPitch());
        });
        on.expression("offsetLoc", (expr, ctx) -> {
            Location l = asLocation(evalExpr(node(expr.get("location")), ctx));
            Object dx = evalExpr(node(expr.get("dx")), ctx);
            Object dy = evalExpr(node(expr.get("dy")), ctx);
            Object dz = evalExpr(node(expr.get("dz")), ctx);
            if (l == null) return null;
            // Without three numbers there is no way to go, and the
            // place stays the same (probed).
            if (!(dx instanceof Number nx) || !(dy instanceof Number ny) || !(dz instanceof Number nz)) {
                return l.clone();
            }
            return l.clone().add(nx.doubleValue(), ny.doubleValue(), nz.doubleValue());
        });
        on.expression("relativeBlock", (expr, ctx) -> {
            Location base = asLocation(evalExpr(node(expr.get("target")), ctx));
            if (base == null || base.getWorld() == null) return null;
            Object amount = evalExpr(node(expr.get("amount")), ctx);
            // Without a number the block itself (probed).
            double n = amount instanceof Number num ? num.doubleValue() : 0;
            return relativeBlock(base, str(expr.get("direction")), n);
        });
        on.expression("world", (expr, ctx) -> Bukkit.getWorld(str(expr.get("name"))));
        on.expression("worldTime", (expr, ctx) -> {
            Object w = evalExpr(node(expr.get("world")), ctx);
            return w instanceof World world ? clockText(world.getTime()) : null;
        });
        on.expression("clockTime", (expr, ctx) -> str(expr.get("text")));
        on.expression("worldWeather", (expr, ctx) -> {
            Object w = evalExpr(node(expr.get("world")), ctx);
            return w instanceof World world ? weatherName(world) : null;
        });
        on.expression("weatherType", (expr, ctx) -> str(expr.get("name")));
        on.expression("worldOf", (expr, ctx) -> {
            // Core language since phase 18 (`world of ...`
            // is plain Skript, probed for player, location
            // and block targets).
            Location l = asLocation(evalExpr(node(expr.get("target")), ctx));
            return l == null ? null : l.getWorld();
        });
    }

    // ------------------------------------------------------------------
    // World operations (phase 18)
    // ------------------------------------------------------------------

    /**
     * The server's main world: the three-argument location()
     * form builds there (probed: it printed 'world', the level
     * world). A location given a world with no value stays
     * worldless instead (probed).
     */
    private static World mainWorld() {
        List<World> worlds = Bukkit.getWorlds();
        return worlds.isEmpty() ? null : worlds.get(0);
    }

    /**
     * The block `amount` blocks in `direction` from a place. The
     * cardinals and above / below are absolute; front / behind go
     * where it looks, up and down, too. All go from the exact
     * place, so 2.5 above the feet of a player is 2 blocks up, but
     * 3 from the center of a block (probed for entities, locations
     * and blocks).
     */
    private static Block relativeBlock(Location from, String direction, double amount) {
        if (direction == null) return null;
        Vector one = switch (direction) {
            case "above" -> new Vector(0, 1, 0);
            case "below" -> new Vector(0, -1, 0);
            case "north" -> new Vector(0, 0, -1);
            case "south" -> new Vector(0, 0, 1);
            case "east" -> new Vector(1, 0, 0);
            case "west" -> new Vector(-1, 0, 0);
            case "front" -> from.getDirection();
            case "behind" -> from.getDirection().multiply(-1);
            default -> null;
        };
        return one == null ? null : from.clone().add(one.multiply(amount)).getBlock();
    }

    /**
     * A world time (ticks, 0..23999 within the day) as a clock
     * text, the way Skript prints a Time (probed): the clock runs
     * 6:00 at 0 ticks, 12:00 at 6000, 18:00 at 12000, 0:00 at
     * 18000; the hour is unpadded, the minutes two digits.
     */
    static String clockText(long ticks) {
        long dayTicks = Math.floorMod(ticks, 24000L);
        long minutes = (360 + dayTicks * 60 / 1000) % 1440;
        long h = minutes / 60;
        long m = minutes % 60;
        return h + ":" + (m < 10 ? "0" : "") + m;
    }

    /** Parse a clock text ("H:MM") back to world ticks, or null when it is not a clock text. */
    static Long clockTicks(String text) {
        if (text == null) return null;
        String[] parts = text.trim().split(":");
        if (parts.length != 2) return null;
        try {
            int h = Integer.parseInt(parts[0]);
            int m = Integer.parseInt(parts[1]);
            if (h < 0 || h > 23 || m < 0 || m > 59) return null;
            long minutes = Math.floorMod(h * 60L + m - 360, 1440L);
            return minutes * 1000 / 60;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /** A world's weather as its Skript name (probed spellings: clear / rain / thunder). */
    private static String weatherName(World world) {
        if (world.isThundering()) return "thunder";
        if (world.hasStorm()) return "rain";
        return "clear";
    }
}
