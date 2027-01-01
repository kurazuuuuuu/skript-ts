package net.krz.skriptts;

import net.krz.skriptts.Engine.Ctx;
import net.krz.skriptts.api.Extension;
import net.kyori.adventure.text.Component;
import org.bukkit.Bukkit;
import org.bukkit.Color;
import org.bukkit.Location;
import org.bukkit.block.data.BlockData;
import org.bukkit.entity.BlockDisplay;
import org.bukkit.entity.Display;
import org.bukkit.entity.Entity;
import org.bukkit.entity.EntityType;
import org.bukkit.entity.ItemDisplay;
import org.bukkit.entity.TextDisplay;
import org.bukkit.inventory.ItemStack;
import org.bukkit.util.Transformation;
import org.joml.AxisAngle4f;
import org.joml.Quaternionf;
import org.joml.Vector3f;

import java.util.List;
import java.util.Map;
import java.util.function.UnaryOperator;

import static net.krz.skriptts.Entities.*;
import static net.krz.skriptts.Items.*;
import static net.krz.skriptts.Texts.*;
import static net.krz.skriptts.Values.*;

/**
 * Display entities: the handlers of its node kinds, and what only they
 * use. What a missing or unusable value does was measured on Skript
 * 2.17.1: the property keeps its value unless a comment says otherwise.
 */
final class DisplaysFeature extends Feature {
    /** The most ticks a teleport can take (Minecraft's limit). */
    private static final int MAX_TELEPORT_TICKS = 59;

    DisplaysFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("spawnDisplay", (stmt, ctx, cont) -> {
            Location at = asLocation(evalExpr(node(stmt.get("at")), ctx));
            // Without a location the original has no last spawned entity
            // afterwards, so the properties reach no older display.
            engine.lastSpawned = at == null || at.getWorld() == null
                    ? null
                    : at.getWorld().spawnEntity(at, switch (str(stmt.get("display"))) {
                        case "text" -> EntityType.TEXT_DISPLAY;
                        case "block" -> EntityType.BLOCK_DISPLAY;
                        default -> EntityType.ITEM_DISPLAY;
                    });
            apply(list(stmt.get("props")), only(Display.class, engine.lastSpawned), ctx);
            cont.run();
        });
        on.statement("setDisplay", (stmt, ctx, cont) -> {
            apply(list(stmt.get("props")), targets(stmt, ctx), ctx);
            cont.run();
        });
        on.statement("removeDisplay", (stmt, ctx, cont) -> {
            targets(stmt, ctx).forEach(Entity::remove);
            cont.run();
        });
        on.statement("mountDisplay", (stmt, ctx, cont) -> {
            List<Display> riders = targets(stmt, ctx);
            if (evalExpr(node(stmt.get("vehicle")), ctx) instanceof Entity vehicle) {
                for (Display rider : riders) {
                    if (!rider.equals(vehicle)) vehicle.addPassenger(rider);
                }
            }
            cont.run();
        });
        on.statement("dismountDisplay", (stmt, ctx, cont) -> {
            targets(stmt, ctx).forEach(Entity::leaveVehicle);
            cont.run();
        });
        on.expression("displaysTagged", (expr, ctx) -> {
            List<Display> found = tagged(Display.class, tag(expr, ctx));
            return found.isEmpty() ? null : found;
        });
        on.expression("displayTagged", (expr, ctx) -> {
            List<Display> found = tagged(Display.class, tag(expr, ctx));
            return found.isEmpty() ? null : found.get(0);
        });
        on.expression("textOfDisplay", (expr, ctx) ->
                evalExpr(node(expr.get("target")), ctx) instanceof TextDisplay display
                        ? LEGACY.serialize(display.text())
                        : null);
        on.condition("chunkLoaded", (cond, ctx) ->
                asLocation(evalExpr(node(cond.get("location")), ctx)) instanceof Location at
                        && at.getWorld() != null
                        && at.getWorld().isChunkLoaded(at.getBlockX() >> 4, at.getBlockZ() >> 4));
    }

    @Override
    void registerBuiltins(Extension on) {
        on.statement("hideDisplay", call -> {
            for (Display display : only(Display.class, call.value("target"))) display.setVisibleByDefault(false);
        }).statement("showDisplay", call -> {
            for (Display display : only(Display.class, call.value("target"))) display.setVisibleByDefault(true);
        });
    }

    private Object tag(Map<String, Object> expr, Ctx ctx) {
        return evalExpr(node(expr.get("tag")), ctx);
    }

    private List<Display> targets(Map<String, Object> stmt, Ctx ctx) {
        return only(Display.class, evalExpr(node(stmt.get("target")), ctx));
    }

    private void apply(List<Object> props, List<Display> displays, Ctx ctx) {
        for (Object o : props) {
            Map<String, Object> prop = node(o);
            switch (str(prop.get("prop"))) {
                case "text" -> {
                    // A number is no text: the original leaves the display as it is.
                    if (evalShown(node(prop.get("value")), ctx) instanceof String s) {
                        Component text = LEGACY.deserialize(s);
                        for (Display d : displays) if (d instanceof TextDisplay t) t.text(text);
                    }
                }
                case "block" -> {
                    BlockData block = blockData(str(prop.get("value")));
                    if (block != null) {
                        for (Display d : displays) if (d instanceof BlockDisplay b) b.setBlock(block);
                    }
                }
                case "item" -> {
                    // An item without a value empties the display.
                    ItemStack item = toItemStack(value(prop, ctx));
                    for (Display d : displays) if (d instanceof ItemDisplay i) i.setItemStack(item);
                }
                case "billboard" -> {
                    Display.Billboard billboard = switch (str(prop.get("value"))) {
                        case "vertical" -> Display.Billboard.VERTICAL;
                        case "horizontal" -> Display.Billboard.HORIZONTAL;
                        case "center" -> Display.Billboard.CENTER;
                        default -> Display.Billboard.FIXED;
                    };
                    for (Display d : displays) d.setBillboard(billboard);
                }
                case "yaw" -> {
                    Float yaw = finite(value(prop, ctx));
                    if (yaw != null) for (Display d : displays) d.setRotation(yaw, d.getPitch());
                }
                case "pitch" -> {
                    Float pitch = finite(value(prop, ctx));
                    if (pitch != null) for (Display d : displays) d.setRotation(d.getYaw(), pitch);
                }
                case "interpolationDelay" -> {
                    Integer ticks = ticks(value(prop, ctx));
                    if (ticks != null) for (Display d : displays) d.setInterpolationDelay(ticks);
                }
                case "interpolationDuration" -> {
                    Integer ticks = ticks(value(prop, ctx));
                    if (ticks != null) for (Display d : displays) d.setInterpolationDuration(ticks);
                }
                case "teleportDuration" -> {
                    Integer ticks = ticks(value(prop, ctx));
                    if (ticks != null) {
                        for (Display d : displays) d.setTeleportDuration(Math.min(ticks, MAX_TELEPORT_TICKS));
                    }
                }
                case "scale" -> {
                    Vector3f v = vector(prop, ctx);
                    if (v != null) transform(displays, t -> new Transformation(
                            t.getTranslation(), t.getLeftRotation(), v, t.getRightRotation()));
                }
                case "translation" -> {
                    Vector3f v = vector(prop, ctx);
                    if (v != null) transform(displays, t -> new Transformation(
                            v, t.getLeftRotation(), t.getScale(), t.getRightRotation()));
                }
                case "leftRotation" -> {
                    Quaternionf q = rotation(prop, ctx);
                    if (q != null) transform(displays, t -> new Transformation(
                            t.getTranslation(), q, t.getScale(), t.getRightRotation()));
                }
                case "rightRotation" -> {
                    Quaternionf q = rotation(prop, ctx);
                    if (q != null) transform(displays, t -> new Transformation(
                            t.getTranslation(), t.getLeftRotation(), t.getScale(), q));
                }
                case "brightness" -> brightness(prop, displays, ctx);
                case "viewRange" -> {
                    Float range = finite(value(prop, ctx));
                    if (range != null) for (Display d : displays) d.setViewRange(Math.max(0, range));
                }
                case "shadowRadius" -> {
                    Float radius = finite(value(prop, ctx));
                    if (radius != null) for (Display d : displays) d.setShadowRadius(Math.max(0, radius));
                }
                case "shadowStrength" -> {
                    Float strength = finite(value(prop, ctx));
                    if (strength != null) for (Display d : displays) d.setShadowStrength(Math.max(0, strength));
                }
                case "background" -> {
                    Color color = Color.fromARGB((int) num(prop.get("alpha")), (int) num(prop.get("red")),
                            (int) num(prop.get("green")), (int) num(prop.get("blue")));
                    for (Display d : displays) if (d instanceof TextDisplay t) t.setBackgroundColor(color);
                }
                case "opacity" -> {
                    // -1 to -128 mean 255 to 128, the way the byte is stored.
                    if (value(prop, ctx) instanceof Number n) {
                        byte opacity = (byte) Math.clamp((long) n.doubleValue(), -128, 255);
                        for (Display d : displays) if (d instanceof TextDisplay t) t.setTextOpacity(opacity);
                    }
                }
                case "lineWidth" -> {
                    if (value(prop, ctx) instanceof Number n) {
                        int width = Math.max(0, (int) n.doubleValue());
                        for (Display d : displays) if (d instanceof TextDisplay t) t.setLineWidth(width);
                    }
                }
                case "textShadow" -> {
                    boolean shadow = Boolean.TRUE.equals(prop.get("value"));
                    for (Display d : displays) if (d instanceof TextDisplay t) t.setShadowed(shadow);
                }
                case "seeThrough" -> {
                    boolean seeThrough = Boolean.TRUE.equals(prop.get("value"));
                    for (Display d : displays) if (d instanceof TextDisplay t) t.setSeeThrough(seeThrough);
                }
                case "align" -> {
                    TextDisplay.TextAlignment alignment = switch (str(prop.get("value"))) {
                        case "left" -> TextDisplay.TextAlignment.LEFT;
                        case "right" -> TextDisplay.TextAlignment.RIGHT;
                        default -> TextDisplay.TextAlignment.CENTER;
                    };
                    for (Display d : displays) if (d instanceof TextDisplay t) t.setAlignment(alignment);
                }
                case "itemTransform" -> {
                    ItemDisplay.ItemDisplayTransform transform = itemTransform(str(prop.get("value")));
                    for (Display d : displays) if (d instanceof ItemDisplay i) i.setItemDisplayTransform(transform);
                }
                case "tag" -> {
                    if (value(prop, ctx) instanceof String tag) {
                        for (Display d : displays) d.addScoreboardTag(tag);
                    }
                }
                case "persistent" -> {
                    boolean persistent = Boolean.TRUE.equals(prop.get("value"));
                    for (Display d : displays) d.setPersistent(persistent);
                }
                case "glowing" -> {
                    boolean glowing = Boolean.TRUE.equals(prop.get("value"));
                    for (Display d : displays) d.setGlowing(glowing);
                }
                case "glowColor" -> {
                    Map<String, Object> rgb = prop.get("value") == null ? null : node(prop.get("value"));
                    Color color = rgb == null ? null : Color.fromRGB(
                            (int) num(rgb.get("red")), (int) num(rgb.get("green")), (int) num(rgb.get("blue")));
                    for (Display d : displays) d.setGlowColorOverride(color);
                }
                default -> logger.warning("skript-ts: unknown display property '" + prop.get("prop") + "'");
            }
        }
    }

    private Object value(Map<String, Object> prop, Ctx ctx) {
        return evalExpr(node(prop.get("value")), ctx);
    }

    /** A block state such as "minecraft:oak_stairs[facing=east]", or null when this server does not know it. */
    private BlockData blockData(String state) {
        try {
            return Bukkit.createBlockData(state);
        } catch (IllegalArgumentException e) {
            logger.warning("skript-ts: unknown block for a display: '" + state + "'");
            return null;
        }
    }

    /**
     * Block light, then sky light, as two writes: on a display that has
     * no override yet, writing one of them sets the other to the same.
     */
    private void brightness(Map<String, Object> prop, List<Display> displays, Ctx ctx) {
        if (prop.get("value") == null) {
            for (Display d : displays) d.setBrightness(null);
            return;
        }
        Map<String, Object> light = node(prop.get("value"));
        Object block = evalExpr(node(light.get("block")), ctx);
        Object sky = evalExpr(node(light.get("sky")), ctx);
        for (Display d : displays) {
            if (block instanceof Number n) {
                int level = lightLevel(n);
                Display.Brightness old = d.getBrightness();
                d.setBrightness(new Display.Brightness(level, old == null ? level : old.getSkyLight()));
            }
            if (sky instanceof Number n) {
                int level = lightLevel(n);
                Display.Brightness old = d.getBrightness();
                d.setBrightness(new Display.Brightness(old == null ? level : old.getBlockLight(), level));
            }
        }
    }

    private static int lightLevel(Number n) {
        return Math.clamp((long) n.doubleValue(), 0, 15);
    }

    private static void transform(List<Display> displays, UnaryOperator<Transformation> change) {
        for (Display d : displays) d.setTransformation(change.apply(d.getTransformation()));
    }

    /** The x, y and z of a property (x alone stands for all three), or null unless all are finite numbers. */
    private Vector3f vector(Map<String, Object> prop, Ctx ctx) {
        Float x = finite(evalExpr(node(prop.get("x")), ctx));
        if (x == null) return null;
        if (prop.get("y") == null || prop.get("z") == null) return new Vector3f(x);
        Float y = finite(evalExpr(node(prop.get("y")), ctx));
        Float z = finite(evalExpr(node(prop.get("z")), ctx));
        return y == null || z == null ? null : new Vector3f(x, y, z);
    }

    private Quaternionf rotation(Map<String, Object> prop, Ctx ctx) {
        Float degrees = finite(evalExpr(node(prop.get("degrees")), ctx));
        if (degrees == null) return null;
        List<Object> axis = list(prop.get("axis"));
        // Through AxisAngle4f, which counts the angle from 0 to 360 degrees:
        // the original stores -90 degrees as 270.
        return new Quaternionf(new AxisAngle4f((float) Math.toRadians(degrees),
                (float) num(axis.get(0)), (float) num(axis.get(1)), (float) num(axis.get(2))));
    }

    private static Float finite(Object value) {
        return value instanceof Number n && Float.isFinite(n.floatValue()) ? n.floatValue() : null;
    }

    private static Integer ticks(Object value) {
        if (!(value instanceof Timespan span)) return null;
        return span.eternal ? Integer.MAX_VALUE : (int) Math.min(span.ms / 50, Integer.MAX_VALUE);
    }

    private static ItemDisplay.ItemDisplayTransform itemTransform(String name) {
        return switch (name) {
            case "ground" -> ItemDisplay.ItemDisplayTransform.GROUND;
            case "fixed" -> ItemDisplay.ItemDisplayTransform.FIXED;
            case "gui" -> ItemDisplay.ItemDisplayTransform.GUI;
            case "head" -> ItemDisplay.ItemDisplayTransform.HEAD;
            case "first person left hand" -> ItemDisplay.ItemDisplayTransform.FIRSTPERSON_LEFTHAND;
            case "first person right hand" -> ItemDisplay.ItemDisplayTransform.FIRSTPERSON_RIGHTHAND;
            case "third person left hand" -> ItemDisplay.ItemDisplayTransform.THIRDPERSON_LEFTHAND;
            case "third person right hand" -> ItemDisplay.ItemDisplayTransform.THIRDPERSON_RIGHTHAND;
            default -> ItemDisplay.ItemDisplayTransform.NONE;
        };
    }
}
