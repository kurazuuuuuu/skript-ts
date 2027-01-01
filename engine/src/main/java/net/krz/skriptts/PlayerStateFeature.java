package net.krz.skriptts;

import net.krz.skriptts.Engine.Ctx;
import org.bukkit.GameMode;
import org.bukkit.NamespacedKey;
import org.bukkit.Registry;
import org.bukkit.attribute.Attribute;
import org.bukkit.attribute.AttributeInstance;
import org.bukkit.entity.Entity;
import org.bukkit.entity.LivingEntity;
import org.bukkit.entity.Player;
import org.bukkit.potion.PotionEffect;
import org.bukkit.potion.PotionEffectType;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static net.krz.skriptts.Values.*;

/** Player state: the handlers of its node kinds, and what only they use. */
final class PlayerStateFeature extends Feature {
    PlayerStateFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement(List.of("setHealth", "setMaxHealth", "setFoodLevel", "setSaturation", "setExperience", "setLevel"), (stmt, ctx, cont) -> {
            // State writes (phase 19) share one conversion
            // core with the generic add / remove changers:
            // build the matching state-expression node and
            // write through writeStateValue, so the units
            // (hearts / drumsticks / points) convert in
            // exactly one place.
            String exprKind = switch (kind(stmt)) {
                case "setHealth" -> "healthOf";
                case "setMaxHealth" -> "maxHealthOf";
                case "setFoodLevel" -> "foodLevelOf";
                case "setSaturation" -> "saturationOf";
                case "setExperience" -> "experienceOf";
                default -> "levelOf";
            };
            Object v = evalExpr(node(stmt.get("value")), ctx);
            if (v instanceof Number n) {
                Map<String, Object> exprNode = new LinkedHashMap<>();
                exprNode.put("kind", exprKind);
                exprNode.put("target", stmt.get("target"));
                writeStateValue(exprNode, ctx, n.doubleValue());
            }
            cont.run();
        });
        on.statement("setGameMode", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target) {
                try {
                    target.setGameMode(GameMode.valueOf(
                            str(stmt.get("name")).toUpperCase(Locale.ROOT)));
                } catch (IllegalArgumentException e) {
                    logger.warning("skript-ts: unknown game mode '" + stmt.get("name") + "'");
                }
            }
            cont.run();
        });
        on.statement("heal", (stmt, ctx, cont) -> {
            // `heal %entity% [by %number%]` (phase 19): no
            // amount refills to the maximum; an amount heals
            // that many hearts.
            if (evalExpr(node(stmt.get("target")), ctx) instanceof LivingEntity le) {
                double max = maxHealth(le);
                if (stmt.get("amount") == null) {
                    le.setHealth(max);
                } else {
                    Object a = evalExpr(node(stmt.get("amount")), ctx);
                    if (a instanceof Number n) {
                        le.setHealth(clampHealth(health(le) + n.doubleValue() * 2.0, max));
                    }
                }
            }
            cont.run();
        });
        on.statement(List.of("addToExpr", "removeFromExpr"), (stmt, ctx, cont) -> {
            // Skript's generic add / remove changers over the
            // numeric state expressions (phase 19): read the
            // current value, shift it, write it back through
            // the same conversion core as the set statements.
            Map<String, Object> exprNode = node(stmt.get("expr"));
            Object cur = evalExpr(exprNode, ctx);
            Object dv = evalExpr(node(stmt.get("value")), ctx);
            if (cur instanceof Number c && dv instanceof Number d) {
                double delta = kind(stmt).equals("addToExpr")
                        ? d.doubleValue() : -d.doubleValue();
                writeStateValue(exprNode, ctx, c.doubleValue() + delta);
            }
            cont.run();
        });
        on.statement("applyPotion", (stmt, ctx, cont) -> {
            // `apply <type> [<level>] to %entity% [for
            // <seconds> seconds]` (phase 19). Defaults probed
            // in the original: level 1, duration 600 ticks
            // (30 seconds). The plain Bukkit call matches the
            // original's wire behavior, including how this
            // Paper version stores instant effects.
            Object t = evalExpr(node(stmt.get("target")), ctx);
            PotionEffectType type = resolvePotionType(str(stmt.get("potion")));
            if (t instanceof LivingEntity le && type != null) {
                int level = stmt.get("level") == null ? 1 : (int) num(stmt.get("level"));
                int duration = stmt.get("durationSeconds") == null
                        ? 600
                        : (int) Math.round(num(stmt.get("durationSeconds")) * 20.0);
                // Not ambient, with particles and an icon (probed).
                le.addPotionEffect(new PotionEffect(type, duration, Math.max(0, level - 1), false));
            }
            cont.run();
        });
        on.statement("removePotion", (stmt, ctx, cont) -> {
            Object t = evalExpr(node(stmt.get("target")), ctx);
            PotionEffectType type = resolvePotionType(str(stmt.get("potion")));
            if (t instanceof LivingEntity le && type != null) {
                le.removePotionEffect(type);
            }
            cont.run();
        });
        // Player / entity state (phase 19): health values are
        // in hearts (half the Bukkit hit points) and food in
        // drumsticks, exactly as the original reads them
        // (probed); saturation is unscaled. Experience is the
        // total points, computed from level + progress.
        on.expression("healthOf", (expr, ctx) -> {
            Object t = evalExpr(node(expr.get("target")), ctx);
            return t instanceof LivingEntity le ? health(le) / 2.0 : null;
        });
        on.expression("maxHealthOf", (expr, ctx) -> {
            Object t = evalExpr(node(expr.get("target")), ctx);
            return t instanceof LivingEntity le ? maxHealth(le) / 2.0 : null;
        });
        on.expression("foodLevelOf", (expr, ctx) -> {
            Object t = evalExpr(node(expr.get("target")), ctx);
            return t instanceof Player p ? p.getFoodLevel() / 2.0 : null;
        });
        on.expression("saturationOf", (expr, ctx) -> {
            Object t = evalExpr(node(expr.get("target")), ctx);
            return t instanceof Player p ? (double) p.getSaturation() : null;
        });
        on.expression("gameModeOf", (expr, ctx) -> {
            Object t = evalExpr(node(expr.get("target")), ctx);
            return t instanceof Player p ? p.getGameMode().name().toLowerCase(Locale.ROOT) : null;
        });
        on.expression("gameModeType", (expr, ctx) -> str(expr.get("name")));
        on.expression("experienceOf", (expr, ctx) -> {
            Object t = evalExpr(node(expr.get("target")), ctx);
            return t instanceof Player p ? (double) p.calculateTotalExperiencePoints() : null;
        });
        on.expression("levelOf", (expr, ctx) -> {
            Object t = evalExpr(node(expr.get("target")), ctx);
            return t instanceof Player p ? (double) p.getLevel() : null;
        });
        on.condition("isSprinting", (cond, ctx) ->
                evalExpr(node(cond.get("target")), ctx) instanceof Player p && p.isSprinting());
        on.condition("isGliding", (cond, ctx) ->
                evalExpr(node(cond.get("target")), ctx) instanceof LivingEntity e && e.isGliding());
        on.condition("isInWater", (cond, ctx) ->
                evalExpr(node(cond.get("target")), ctx) instanceof Entity e && e.isInWater());
        on.condition("isRiding", (cond, ctx) ->
                evalExpr(node(cond.get("target")), ctx) instanceof Entity e && e.isInsideVehicle());
        // Only what the client shows; the server sends the real
        // experience whenever that changes.
        on.statement("showExperience", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player p
                    && evalExpr(node(stmt.get("progress")), ctx) instanceof Number progress
                    && evalExpr(node(stmt.get("level")), ctx) instanceof Number level
                    && !Double.isNaN(progress.doubleValue())) {
                p.sendExperienceChange((float) Math.clamp(progress.doubleValue(), 0.0, 1.0),
                        Math.max(0, level.intValue()));
            }
            cont.run();
        });
        on.statement("showRealExperience", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player p) {
                p.sendExperienceChange(p.getExp(), p.getLevel());
            }
            cont.run();
        });
    }

    // ------------------------------------------------------------------
    // Player / entity state (phase 19)
    // ------------------------------------------------------------------

    /**
     * A living entity's current health in Bukkit hit points, as a
     * program sees it: 0 for an entity that is gone (killed,
     * removed, its chunk unloaded, a player who left). The object
     * a variable still holds keeps its last health, also a health
     * written after that. Probed: the original reads 0 there, and
     * `heal ... by` counts from that 0 as well.
     */
    private static double health(LivingEntity entity) {
        return entity.isDead() ? 0.0 : entity.getHealth();
    }

    /** A living entity's maximum health in Bukkit hit points (the max-health attribute's value). */
    private static double maxHealth(LivingEntity entity) {
        AttributeInstance attr = entity.getAttribute(Attribute.MAX_HEALTH);
        return attr != null ? attr.getValue() : 20.0;
    }

    /** Clamp a hit-point value into the range Bukkit's setHealth accepts. */
    private static double clampHealth(double hp, double max) {
        return Math.max(0.0, Math.min(max, hp));
    }

    /**
     * Write a numeric state expression (phase 19): the value is in
     * the expression's own units and converts here — health and
     * max health in hearts (×2 into hit points / the attribute
     * base), food level in drumsticks (×2, rounded to whole
     * points, clamped to 0..20 — all probed), saturation raw,
     * experience as total points, level as whole levels. A target
     * of the wrong kind (food on a zombie, health on a text) is
     * left alone, like the original's failed changes.
     */
    private void writeStateValue(Map<String, Object> expr, Ctx ctx, double value) {
        Object target = evalExpr(node(expr.get("target")), ctx);
        switch (kind(expr)) {
            case "healthOf" -> {
                if (target instanceof LivingEntity le) {
                    le.setHealth(clampHealth(value * 2.0, maxHealth(le)));
                }
            }
            case "maxHealthOf" -> {
                if (target instanceof LivingEntity le) {
                    AttributeInstance attr = le.getAttribute(Attribute.MAX_HEALTH);
                    if (attr != null) {
                        attr.setBaseValue(Math.max(0.0, value * 2.0));
                        double max = maxHealth(le);
                        if (le.getHealth() > max) le.setHealth(max);
                    }
                }
            }
            case "foodLevelOf" -> {
                if (target instanceof Player p) {
                    long points = Math.round(value * 2.0);
                    p.setFoodLevel((int) Math.max(0, Math.min(20, points)));
                }
            }
            case "saturationOf" -> {
                if (target instanceof Player p) {
                    p.setSaturation((float) Math.max(0.0, value));
                }
            }
            case "experienceOf" -> {
                if (target instanceof Player p) {
                    setTotalExperience((int) Math.max(0, Math.round(value)), p);
                }
            }
            case "levelOf" -> {
                if (target instanceof Player p) {
                    p.setLevel((int) Math.max(0, Math.round(value)));
                }
            }
            default -> logger.warning("skript-ts: not a writable state expression: " + kind(expr));
        }
    }

    /**
     * Set a player's experience from a TOTAL point count (phase
     * 19). Bukkit's own setTotalExperience(int) writes only the
     * total field — it does not move the level or the progress
     * bar (probed: after it, getLevel() still read 0) — so the
     * total is decomposed with the vanilla level curve and all
     * three fields are written, the state the original's set
     * produces (level 4 + progress 7/15 for a total of 47).
     */
    private static void setTotalExperience(int total, Player player) {
        int level = 0;
        while (totalExperienceForLevel(level + 1) <= total) level++;
        int atLevel = totalExperienceForLevel(level);
        int toNext = experienceToNextLevel(level);
        float progress = toNext <= 0 ? 0.0f : (float) (total - atLevel) / (float) toNext;
        player.setLevel(level);
        player.setExp(progress);
        player.setTotalExperience(total);
    }

    /** Total experience points needed to REACH a level (the vanilla cumulative curve). */
    private static int totalExperienceForLevel(int level) {
        if (level <= 16) return level * level + 6 * level;
        if (level <= 31) return (int) (2.5 * level * level - 40.5 * level + 360);
        return (int) (4.5 * level * level - 162.5 * level + 2220);
    }

    /** Points from a level to the next (the vanilla per-level curve). */
    private static int experienceToNextLevel(int level) {
        if (level < 15) return 2 * level + 7;
        if (level < 30) return 5 * level - 38;
        return 9 * level - 158;
    }

    /**
     * A potion effect type from its Skript display name (phase
     * 19): spaces become underscores and the two irregular names
     * map by hand ("dolphin's grace" is `dolphins_grace` in the
     * registry, "swiftness" is an alias of speed).
     */
    private static PotionEffectType resolvePotionType(String displayName) {
        String key = switch (displayName) {
            case "dolphin's grace" -> "dolphins_grace";
            case "swiftness" -> "speed";
            default -> displayName.replace(' ', '_');
        };
        return Registry.POTION_EFFECT_TYPE.get(NamespacedKey.minecraft(key));
    }
}
