package net.krz.skriptts;

import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.OfflinePlayer;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.util.Vector;

import java.util.List;

import static net.krz.skriptts.Values.*;

/** World: the handlers of its node kinds, and what only they use. */
final class WorldFeature extends Feature {
    WorldFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("teleport", (stmt, ctx, cont) -> {
            Object target = evalExpr(node(stmt.get("target")), ctx);
            Object loc = evalExpr(node(stmt.get("location")), ctx);
            if (target instanceof Entity e && loc instanceof Location l) {
                e.teleport(l);
            }
            cont.run();
        });
        on.statement("setBlock", (stmt, ctx, cont) -> {
            // Write an item value's material at a location
            // (phase 18). An air item clears the block; a
            // value with no material leaves it standing.
            Object loc = evalExpr(node(stmt.get("location")), ctx);
            if (loc instanceof Location l && l.getWorld() != null) {
                Material mat = engine.materialOf(evalExpr(node(stmt.get("item")), ctx));
                if (mat != null) l.getBlock().setType(mat);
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
        on.expression("locationOf", (expr, ctx) -> {
            Object target = evalExpr(node(expr.get("target")), ctx);
            if (target instanceof Player p) return p.getLocation();
            // A block's location is its CENTER in Skript
            // (probed phase 18: `location of` a block at
            // (30, 70, 30) reads x-coordinate 30.5).
            if (target instanceof Block b) return b.getLocation().add(0.5, 0.5, 0.5);
            if (target instanceof Entity e) return e.getLocation();
            // Where they left, as in the original.
            if (target instanceof OfflinePlayer op) return op.getLocation();
            return null;
        });
        on.expression("blockAt", (expr, ctx) -> {
            Object loc = evalExpr(node(expr.get("location")), ctx);
            return loc instanceof Location l && l.getWorld() != null ? l.getBlock() : null;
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
                if (!(wv instanceof World worldValue)) return null;
                w = worldValue;
            } else {
                // The three-argument form builds in the
                // server's main world (probed: it printed
                // 'world', the level world).
                List<World> worlds = Bukkit.getWorlds();
                if (worlds.isEmpty()) return null;
                w = worlds.get(0);
            }
            return new Location(w, nx.doubleValue(), ny.doubleValue(), nz.doubleValue());
        });
        on.expression(List.of("xOf", "yOf", "zOf"), (expr, ctx) -> {
            Object target = evalExpr(node(expr.get("target")), ctx);
            if (!(target instanceof Location l)) return null;
            return switch (kind(expr)) {
                case "xOf" -> l.getX();
                case "yOf" -> l.getY();
                default -> l.getZ();
            };
        });
        on.expression("offsetLoc", (expr, ctx) -> {
            Object loc = evalExpr(node(expr.get("location")), ctx);
            Object dx = evalExpr(node(expr.get("dx")), ctx);
            Object dy = evalExpr(node(expr.get("dy")), ctx);
            Object dz = evalExpr(node(expr.get("dz")), ctx);
            if (!(loc instanceof Location l)
                    || !(dx instanceof Number nx) || !(dy instanceof Number ny) || !(dz instanceof Number nz)) {
                return null;
            }
            return l.clone().add(nx.doubleValue(), ny.doubleValue(), nz.doubleValue());
        });
        on.expression("relativeBlock", (expr, ctx) -> {
            Object base = baseBlock(evalExpr(node(expr.get("target")), ctx));
            if (!(base instanceof Block b)) return null;
            Object amount = evalExpr(node(expr.get("amount")), ctx);
            double n = amount instanceof Number num ? num.doubleValue() : 1;
            return relativeBlock(b, str(expr.get("direction")), n);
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
            Object target = evalExpr(node(expr.get("target")), ctx);
            if (target instanceof Player p) return p.getWorld();
            if (target instanceof Location l) return l.getWorld();
            if (target instanceof Block b) return b.getWorld();
            if (target instanceof Entity e) return e.getWorld();
            return null;
        });
    }

    // ------------------------------------------------------------------
    // World operations (phase 18)
    // ------------------------------------------------------------------

    /** The block a relative-block target addresses: itself, its location's block, or an entity's block. */
    private static Block baseBlock(Object target) {
        if (target instanceof Block b) return b;
        if (target instanceof Location l) return l.getWorld() == null ? null : l.getBlock();
        if (target instanceof Entity e) return e.getLocation().getBlock();
        return null;
    }

    /**
     * The block `amount` blocks in `direction` from a base block.
     * The cardinals and above / below are absolute steps; front /
     * behind follow the base location's facing direction (a
     * block's own location faces south — Bukkit locations default
     * to yaw 0 — matching the original, probed: the block in
     * front of a block at (30, 70, 30) is the one at z 31).
     */
    private static Block relativeBlock(Block base, String direction, double amount) {
        if (direction == null) return null;
        int n = (int) Math.round(amount);
        return switch (direction) {
            case "above" -> base.getRelative(0, n, 0);
            case "below" -> base.getRelative(0, -n, 0);
            case "north" -> base.getRelative(0, 0, -n);
            case "south" -> base.getRelative(0, 0, n);
            case "east" -> base.getRelative(n, 0, 0);
            case "west" -> base.getRelative(-n, 0, 0);
            case "front", "behind" -> {
                Location loc = base.getLocation();
                org.bukkit.util.Vector dir = loc.getDirection();
                double sign = "front".equals(direction) ? amount : -amount;
                yield loc.clone().add(dir.multiply(sign)).getBlock();
            }
            default -> null;
        };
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
