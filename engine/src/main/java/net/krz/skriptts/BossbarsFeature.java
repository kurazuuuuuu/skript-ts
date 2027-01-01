package net.krz.skriptts;

import net.krz.skriptts.Engine.Ctx;
import org.bukkit.Bukkit;
import org.bukkit.NamespacedKey;
import org.bukkit.boss.BarColor;
import org.bukkit.boss.BarFlag;
import org.bukkit.boss.BarStyle;
import org.bukkit.boss.BossBar;
import org.bukkit.boss.KeyedBossBar;
import org.bukkit.entity.Player;

import java.util.Map;

import static net.krz.skriptts.Values.*;

/** Bossbars: the handlers of its node kinds, and what only they use. */
final class BossbarsFeature extends Feature {
    BossbarsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        // Boss bar writes (phase 27, review items R-1 /
        // R-4 / R-5 / R-7): one family policy, probed
        // against the original. The non-bar operand is
        // evaluated FIRST and the bar operand second, BOTH
        // unconditionally — the original evaluates the
        // value even when the bar has no value (measured
        // with side-effecting functions). A write whose
        // value is missing or wrong-typed is a no-op (the
        // original is silent; the engine logs a warning as
        // diagnostics), and an unknown literal color /
        // style name on the write path is a no-op with a
        // warning — NOT the create path's white / solid
        // default (the original accepts the value but never
        // converts an unrecognized one).
        on.statement("setBossBarTitle", (stmt, ctx, cont) -> {
            String title = renderText(node(stmt.get("title")), ctx);
            if (evalExpr(node(stmt.get("bar")), ctx) instanceof BossBar bar) {
                bar.setTitle(title);
            }
            cont.run();
        });
        on.statement("setBossBarColor", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("bar")), ctx) instanceof BossBar bar) {
                String name = str(stmt.get("name"));
                BarColor color = bossBarColorStrict(name);
                if (color == null) {
                    logger.warning("skript-ts: unknown boss bar color '" + name + "' in setBossBarColor");
                } else {
                    bar.setColor(color);
                }
            }
            cont.run();
        });
        on.statement("setBossBarProgress", (stmt, ctx, cont) -> {
            // Progress is a fraction the original clamps
            // to 0..1 (probed: writing 50 reads back 1).
            Object value = evalExpr(node(stmt.get("value")), ctx);
            if (evalExpr(node(stmt.get("bar")), ctx) instanceof BossBar bar) {
                if (value == null) {
                    logger.warning("skript-ts: setBossBarProgress with no value");
                } else if (value instanceof Number n) {
                    double d = n.doubleValue();
                    bar.setProgress(Double.isNaN(d) ? 0.0 : Math.max(0.0, Math.min(1.0, d)));
                } else {
                    logger.warning("skript-ts: setBossBarProgress with a non-number value: " + value);
                }
            }
            cont.run();
        });
        on.statement("addBossBarViewer", (stmt, ctx, cont) -> {
            Object viewer = evalExpr(node(stmt.get("viewer")), ctx);
            if (evalExpr(node(stmt.get("bar")), ctx) instanceof BossBar bar
                    && viewer instanceof Player p) {
                bar.addPlayer(p);
            }
            cont.run();
        });
        on.statement("removeBossBarViewer", (stmt, ctx, cont) -> {
            Object viewer = evalExpr(node(stmt.get("viewer")), ctx);
            if (evalExpr(node(stmt.get("bar")), ctx) instanceof BossBar bar
                    && viewer instanceof Player p) {
                bar.removePlayer(p);
            }
            cont.run();
        });
        on.statement("deleteKeyedBossBar", (stmt, ctx, cont) -> {
            Object k = evalExpr(node(stmt.get("key")), ctx);
            NamespacedKey nk = k instanceof String text ? bossBarKey(text) : null;
            if (nk != null) {
                Bukkit.removeBossBar(nk);
            }
            cont.run();
        });
        on.statement("setBossBarStyle", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("bar")), ctx) instanceof BossBar bar) {
                String style = str(stmt.get("style"));
                BarStyle resolved = bossBarStyleStrict(style);
                if (resolved == null) {
                    logger.warning("skript-ts: unknown boss bar style '" + style + "' in setBossBarStyle");
                } else {
                    bar.setStyle(resolved);
                }
            }
            cont.run();
        });
        on.statement("setBossBarFlag", (stmt, ctx, cont) -> {
            BarFlag flag = bossBarFlag(str(stmt.get("flag")));
            if (flag != null
                    && evalExpr(node(stmt.get("bar")), ctx) instanceof BossBar bar) {
                if (Boolean.TRUE.equals(stmt.get("enabled"))) {
                    bar.addFlag(flag);
                } else {
                    bar.removeFlag(flag);
                }
            }
            cont.run();
        });
        on.statement("createBossBarSection", (stmt, ctx, cont) -> {
            // The section creation form (phase 24): create
            // the bar, run the body with it in the
            // event-bossbar slot, then bind the target
            // variable (setVar's assignment, scalar or
            // whole-list) and restore the slot. An invalid
            // key yields no bar: the body is skipped and the
            // target keeps its old value, mirroring how the
            // original's runtime error aborts the set.
            BossBar bar = createSectionBar(stmt, ctx);
            if (bar == null) {
                cont.run();
            } else {
                BossBar previous = ctx.eventBossBar;
                ctx.eventBossBar = bar;
                engine.execRange(list(stmt.get("body")), 0, ctx, () -> {
                    ctx.eventBossBar = previous;
                    Map<String, Object> target = node(stmt.get("target"));
                    if ("variableList".equals(kind(target)) || "localVariableList".equals(kind(target))) {
                        engine.assignList(storeFor(target, ctx), str(target.get("name")), bar);
                    } else {
                        storeFor(target, ctx).set(varKey(target, ctx), scalarValue(bar));
                    }
                    cont.run();
                });
            }
        });
        on.condition("bossBarDarkensSky", (cond, ctx) -> {
            Object b = evalExpr(node(cond.get("bar")), ctx);
            return b instanceof BossBar bar && bar.hasFlag(BarFlag.DARKEN_SKY);
        });
        on.condition("bossBarCreatesFog", (cond, ctx) -> {
            Object b = evalExpr(node(cond.get("bar")), ctx);
            return b instanceof BossBar bar && bar.hasFlag(BarFlag.CREATE_FOG);
        });
        on.condition("bossBarPlaysBossMusic", (cond, ctx) -> {
            Object b = evalExpr(node(cond.get("bar")), ctx);
            return b instanceof BossBar bar && bar.hasFlag(BarFlag.PLAY_BOSS_MUSIC);
        });
        // Boss bars (phase 21): a bar is a live Bukkit
        // BossBar value. Creation defaults were probed on
        // the wire (empty title, progress 1, white, solid);
        // Bukkit's createBossBar starts at progress 1 with
        // the given title read as legacy text, matching the
        // engine's section-string text model.
        on.expression("bossBar", (expr, ctx) -> {
            String title = titleText(expr, ctx);
            if (title == null) return null;
            return Bukkit.createBossBar(title, bossBarColor(str(expr.get("color"))), BarStyle.SOLID);
        });
        on.expression("bossBarTitleOf", (expr, ctx) -> {
            Object b = evalExpr(node(expr.get("bar")), ctx);
            return b instanceof BossBar bar ? bar.getTitle() : null;
        });
        on.expression("bossBarProgressOf", (expr, ctx) -> {
            Object b = evalExpr(node(expr.get("bar")), ctx);
            return b instanceof BossBar bar ? bar.getProgress() : null;
        });
        // Keyed boss bars (phase 24): a keyed bar is a live
        // Bukkit KeyedBossBar in the server's persistent boss
        // bar storage. Creating resets any bar stored under
        // the key to a fresh one (probed on the original);
        // Bukkit's createBossBar starts at progress 0 with
        // the given title, the probed fresh state. Fetching
        // never creates; an invalid key yields no value.
        on.expression("keyedBossBar", (expr, ctx) -> {
            Object k = evalExpr(node(expr.get("key")), ctx);
            NamespacedKey nk = k instanceof String text ? bossBarKey(text) : null;
            String title = titleText(expr, ctx);
            if (nk == null || title == null) return null;
            if (Bukkit.getBossBar(nk) != null) {
                Bukkit.removeBossBar(nk);
            }
            return Bukkit.createBossBar(nk, title,
                    bossBarColor(str(expr.get("color"))), BarStyle.SOLID);
        });
        on.expression("keyedBossBarOf", (expr, ctx) -> {
            Object k = evalExpr(node(expr.get("key")), ctx);
            NamespacedKey nk = k instanceof String text ? bossBarKey(text) : null;
            return nk == null ? null : Bukkit.getBossBar(nk);
        });
        on.expression("bossBarKeyOf", (expr, ctx) -> {
            Object b = evalExpr(node(expr.get("bar")), ctx);
            return b instanceof KeyedBossBar keyed ? keyed.getKey().toString() : null;
        });
        on.expression("bossBarStyleOf", (expr, ctx) -> {
            Object b = evalExpr(node(expr.get("bar")), ctx);
            return b instanceof BossBar bar ? bossBarStyleName(bar.getStyle()) : null;
        });
        on.expression("eventBossBar", (expr, ctx) -> ctx.eventBossBar);
    }

    /** The title of a new bar: empty without one, null (so there is no bar) when it is missing or no text (probed). */
    private String titleText(Map<String, Object> expr, Ctx ctx) {
        if (expr.get("title") == null) return "";
        return evalExpr(node(expr.get("title")), ctx) instanceof String title ? title : null;
    }

    /** A boss bar color name to Bukkit's enum (phase 21); anything else — including no color — is the probed default, white. */
    private static BarColor bossBarColor(String name) {
        if (name == null) return BarColor.WHITE;
        return switch (name) {
            case "pink" -> BarColor.PINK;
            case "blue" -> BarColor.BLUE;
            case "red" -> BarColor.RED;
            case "green" -> BarColor.GREEN;
            case "yellow" -> BarColor.YELLOW;
            case "purple" -> BarColor.PURPLE;
            default -> BarColor.WHITE;
        };
    }

    /**
     * A boss bar key text to a NamespacedKey (phase 24), or null
     * when the key is invalid. The original validates keys with
     * runtime script errors (an invalid key makes the keyed
     * expressions yield nothing): the text is a full namespaced
     * key split at the first ':' (a bare key lives in the
     * minecraft namespace); both parts must be non-empty, the
     * namespace allows lowercase letters, digits and . _ -, the
     * key part additionally allows /. Anything else (uppercase,
     * spaces, a second colon, an empty part) is invalid.
     */
    private static NamespacedKey bossBarKey(String text) {
        if (text == null) return null;
        String namespace = "minecraft";
        String key = text;
        int colon = text.indexOf(':');
        if (colon >= 0) {
            namespace = text.substring(0, colon);
            key = text.substring(colon + 1);
            if (key.indexOf(':') >= 0) return null;
        }
        if (namespace.isEmpty() || key.isEmpty()) return null;
        for (int i = 0; i < namespace.length(); i++) {
            char c = namespace.charAt(i);
            if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')
                    || c == '.' || c == '_' || c == '-')) return null;
        }
        for (int i = 0; i < key.length(); i++) {
            char c = key.charAt(i);
            if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')
                    || c == '.' || c == '_' || c == '-' || c == '/')) return null;
        }
        return new NamespacedKey(namespace, key);
    }

    /**
     * A boss bar color name for the WRITE path only (phase
     * 27): the same mapping as {@link #bossBarColor}, but null
     * for an unknown name. The original accepts a color value
     * through an expression on the write path but never
     * converts an unrecognized one — the write is a silent
     * no-op there (probed) — so null tells the caller to skip
     * the write and log a warning. Create paths keep the
     * defaulting helper.
     */
    private static BarColor bossBarColorStrict(String name) {
        if (name == null) return null;
        return switch (name) {
            case "pink" -> BarColor.PINK;
            case "blue" -> BarColor.BLUE;
            case "red" -> BarColor.RED;
            case "green" -> BarColor.GREEN;
            case "yellow" -> BarColor.YELLOW;
            case "purple" -> BarColor.PURPLE;
            case "white" -> BarColor.WHITE;
            default -> null;
        };
    }

    /**
     * A boss bar style name to Bukkit's enum (phase 24),
     * strict since phase 27: like {@link #bossBarColorStrict},
     * null for an unknown name so the write path skips the
     * write with a warning. (Styles have no create-path use —
     * a fresh bar is always solid — so no defaulting variant
     * is kept.)
     */
    private static BarStyle bossBarStyleStrict(String name) {
        if (name == null) return null;
        return switch (name) {
            case "solid" -> BarStyle.SOLID;
            case "6 notches" -> BarStyle.SEGMENTED_6;
            case "10 notches" -> BarStyle.SEGMENTED_10;
            case "12 notches" -> BarStyle.SEGMENTED_12;
            case "20 notches" -> BarStyle.SEGMENTED_20;
            default -> null;
        };
    }

    /** A Bukkit bar style to the text the original's `style of` read prints (phase 24, probed): "solid" or "N segments". */
    private static String bossBarStyleName(BarStyle style) {
        return switch (style) {
            case SEGMENTED_6 -> "6 segments";
            case SEGMENTED_10 -> "10 segments";
            case SEGMENTED_12 -> "12 segments";
            case SEGMENTED_20 -> "20 segments";
            default -> "solid";
        };
    }

    /** A boss bar flag name (phase 24) to Bukkit's BarFlag; null for anything else. */
    private static BarFlag bossBarFlag(String name) {
        if (name == null) return null;
        return switch (name) {
            case "darkenSky" -> BarFlag.DARKEN_SKY;
            case "createFog" -> BarFlag.CREATE_FOG;
            case "playBossMusic" -> BarFlag.PLAY_BOSS_MUSIC;
            default -> null;
        };
    }

    /**
     * The bar a createBossBarSection statement creates (phase
     * 24): keyed when the node carries a key (resetting any bar
     * stored under it, like the keyedBossBar expression), plain
     * otherwise. Null means the key was invalid.
     */
    private BossBar createSectionBar(Map<String, Object> stmt, Ctx ctx) {
        BarColor color = bossBarColor(str(stmt.get("color")));
        if (stmt.get("key") != null) {
            Object k = evalExpr(node(stmt.get("key")), ctx);
            NamespacedKey nk = k instanceof String text ? bossBarKey(text) : null;
            if (nk == null) return null;
            if (Bukkit.getBossBar(nk) != null) Bukkit.removeBossBar(nk);
            return Bukkit.createBossBar(nk, "", color, BarStyle.SOLID);
        }
        return Bukkit.createBossBar("", color, BarStyle.SOLID);
    }
}
