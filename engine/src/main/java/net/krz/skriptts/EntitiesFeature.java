package net.krz.skriptts;

import net.kyori.adventure.text.Component;
import org.bukkit.Location;
import org.bukkit.NamespacedKey;
import org.bukkit.attribute.Attribute;
import org.bukkit.attribute.AttributeInstance;
import org.bukkit.attribute.AttributeModifier;
import org.bukkit.attribute.AttributeModifier.Operation;
import org.bukkit.entity.Entity;
import org.bukkit.entity.EntityType;
import org.bukkit.entity.LivingEntity;
import org.bukkit.entity.Player;
import org.bukkit.inventory.EntityEquipment;
import org.bukkit.inventory.ItemStack;
import org.bukkit.util.Vector;

import java.util.Locale;
import java.util.Map;

import static net.krz.skriptts.Items.*;
import static net.krz.skriptts.Texts.*;
import static net.krz.skriptts.Values.*;

/** Entities: the handlers of its node kinds, and what only they use. */
final class EntitiesFeature extends Feature {
    EntitiesFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("setEquipment", (stmt, ctx, cont) -> {
            // Write one equipment slot of a living entity.
            // The item value materializes like give's (a
            // bare type name becomes a fresh stack); an item
            // expression with no value clears the slot.
            if (evalExpr(node(stmt.get("target")), ctx) instanceof LivingEntity le
                    && le.getEquipment() != null) {
                ItemStack stack = toItemStack(evalExpr(node(stmt.get("item")), ctx));
                setEquipmentItem(le.getEquipment(), str(stmt.get("slot")), stack);
            }
            cont.run();
        });
        on.statement("setCustomName", (stmt, ctx, cont) -> {
            // Rename an entity: the name text is a §-coded
            // string, stored as a component like item names.
            // As probed: the name also becomes visible, an empty
            // one stays an empty name, and an expression with no
            // value takes the name away. A player's is their
            // display name, which cannot be taken away.
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Entity e) {
                Object text = evalShown(node(stmt.get("name")), ctx);
                Component name = text == null ? null : LEGACY.deserialize(stringify(text));
                if (!(e instanceof Player p)) nameEntity(e, name);
                else if (name != null) p.displayName(name);
            }
            cont.run();
        });
        on.statement("clearCustomName", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Entity e && !(e instanceof Player)) {
                nameEntity(e, null);
            }
            cont.run();
        });
        on.statement("setCustomNameVisible", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Entity e) {
                e.setCustomNameVisible(Boolean.TRUE.equals(stmt.get("visible")));
            }
            cont.run();
        });
        on.statement("setAi", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof LivingEntity le) {
                le.setAI(Boolean.TRUE.equals(stmt.get("enabled")));
            }
            cont.run();
        });
        on.statement("addEntityTag", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Entity e) {
                e.addScoreboardTag(str(stmt.get("tag")));
            }
            cont.run();
        });
        on.statement("removeEntityTag", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Entity e) {
                e.removeScoreboardTag(str(stmt.get("tag")));
            }
            cont.run();
        });
        on.statement("setAttribute", (stmt, ctx, cont) -> {
            // Write an attribute's BASE value (reads
            // through attributeOf are totals). An entity
            // without the attribute instance is left alone.
            Object v = evalExpr(node(stmt.get("value")), ctx);
            if (evalExpr(node(stmt.get("target")), ctx) instanceof LivingEntity le
                    && v instanceof Number n) {
                Attribute attr = attributeByName(str(stmt.get("attribute")));
                AttributeInstance inst = attr == null ? null : le.getAttribute(attr);
                if (inst != null) inst.setBaseValue(n.doubleValue());
            }
            cont.run();
        });
        on.statement("setAttributeModifier", (stmt, ctx, cont) -> {
            AttributeInstance attribute = attributeIn(stmt, ctx);
            Object v = evalExpr(node(stmt.get("amount")), ctx);
            if (attribute != null && v instanceof Number n && Double.isFinite(n.doubleValue())) {
                NamespacedKey key = modifierKey(stmt);
                AttributeModifier modifier = switch (str(stmt.get("operation"))) {
                    case "add" -> new AttributeModifier(key, n.doubleValue(), Operation.ADD_NUMBER);
                    case "add share" -> new AttributeModifier(key, n.doubleValue(), Operation.ADD_SCALAR);
                    // The server multiplies by 1 + the amount.
                    default -> new AttributeModifier(key, n.doubleValue() - 1, Operation.MULTIPLY_SCALAR_1);
                };
                // Nothing to send when a timer sets what is there.
                if (!modifier.equals(attribute.getModifier(key))) {
                    attribute.removeModifier(key);
                    attribute.addTransientModifier(modifier);
                }
            }
            cont.run();
        });
        on.statement("removeAttributeModifier", (stmt, ctx, cont) -> {
            AttributeInstance from = attributeIn(stmt, ctx);
            if (from != null) from.removeModifier(modifierKey(stmt));
            cont.run();
        });
        on.expression("totalAttributeOf", (expr, ctx) -> {
            AttributeInstance of = attributeIn(expr, ctx);
            return of == null ? null : of.getValue();
        });
        on.statement("setVelocity", (stmt, ctx, cont) -> {
            Object x = evalExpr(node(stmt.get("x")), ctx);
            Object y = evalExpr(node(stmt.get("y")), ctx);
            Object z = evalExpr(node(stmt.get("z")), ctx);
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Entity e
                    && x instanceof Number xn && y instanceof Number yn && z instanceof Number zn) {
                e.setVelocity(new Vector(xn.doubleValue(), yn.doubleValue(), zn.doubleValue()));
            }
            cont.run();
        });
        on.statement("spawnEntity", (stmt, ctx, cont) -> {
            // `spawn [<n> of] <type> at %location/entity%`
            // (phase 19); the last spawned entity is kept
            // for the lastSpawnedEntity expression.
            Location loc = asLocation(evalExpr(node(stmt.get("at")), ctx));
            EntityType type = resolveEntityType(str(stmt.get("entityType")));
            engine.lastSpawned = null; // also when nothing is spawned (probed)
            if (loc != null && loc.getWorld() != null && type != null) {
                int count = stmt.get("count") == null ? 1 : (int) num(stmt.get("count"));
                for (int i = 0; i < count; i++) {
                    engine.lastSpawned = loc.getWorld().spawnEntity(loc, type);
                }
            }
            cont.run();
        });
        on.statement("dropItem", (stmt, ctx, cont) -> {
            // `drop %item% at %location/entity%` (phase 19):
            // the item appears in the world at the spot (the
            // original scatters it slightly, like
            // dropItemNaturally).
            Location loc = asLocation(evalExpr(node(stmt.get("at")), ctx));
            ItemStack stack = toItemStack(evalExpr(node(stmt.get("item")), ctx));
            if (loc != null && loc.getWorld() != null && stack != null
                    && !stack.getType().isAir() && stack.getAmount() > 0) {
                loc.getWorld().dropItemNaturally(loc, stack);
            }
            cont.run();
        });
        on.condition("hasAi", (cond, ctx) -> {
            // Entity AI (ext-entity wave): a living entity
            // with AI disabled stands still; a non-living
            // target has no AI to read (false).
            Object target = evalExpr(node(cond.get("target")), ctx);
            return target instanceof LivingEntity le && le.hasAI();
        });
        on.condition("hasEntityTag", (cond, ctx) -> {
            // Scoreboard tags (ext-entity wave): membership
            // in the entity's Bukkit scoreboard tag set, in any
            // case, while adding and removing are exact (probed).
            String tag = str(cond.get("tag"));
            return evalExpr(node(cond.get("target")), ctx) instanceof Entity e
                    && e.getScoreboardTags().stream().anyMatch(tag::equalsIgnoreCase);
        });
        on.condition("customNameVisible", (cond, ctx) -> {
            Object target = evalExpr(node(cond.get("target")), ctx);
            return target instanceof Entity e && e.isCustomNameVisible();
        });
        on.expression("lastSpawnedEntity", (expr, ctx) -> engine.lastSpawned);
        on.expression("fallDistanceOf", (expr, ctx) ->
                evalExpr(node(expr.get("target")), ctx) instanceof Entity e ? exact(e.getFallDistance()) : null);
        on.statement("setFallDistance", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Entity e
                    && evalExpr(node(stmt.get("value")), ctx) instanceof Number n) {
                e.setFallDistance(n.floatValue());
            }
            cont.run();
        });
        // Entity equipment (ext-entity wave): one slot of
        // a living entity's equipment. An empty slot reads
        // as the air item, exactly like the hands (probed:
        // the original's slot read of an empty slot is an
        // amount-0 air stack, whose string form is
        // "0 airs" — the engine normalizes it to the plain
        // air item, the recorded G3 string-form divergence
        // the toolOf reads already carry). A non-living
        // target has no equipment at all (no value).
        on.expression("equipmentOf", (expr, ctx) -> {
            Object target = evalExpr(node(expr.get("target")), ctx);
            if (!(target instanceof LivingEntity le) || le.getEquipment() == null) return null;
            return normalizeHand(equipmentItem(le.getEquipment(), str(expr.get("slot"))));
        });
        // An entity's custom (name-tag) name as a §-coded
        // string, or no value when unnamed. A player's is
        // their display name, which starts as the account
        // name; an item's is its name (both probed).
        on.expression("customNameOf", (expr, ctx) -> {
            Object target = evalExpr(node(expr.get("target")), ctx);
            if (target instanceof ItemStack stack) return displayNameOf(stack);
            if (target instanceof Player p) return LEGACY.serialize(p.displayName());
            if (!(target instanceof Entity e)) return null;
            Component name = e.customName();
            return name == null ? null : LEGACY.serialize(name);
        });
        // General attributes (ext-entity wave): the BASE
        // value of the named attribute, in raw Bukkit
        // units — "max health" is hit points here, not
        // maxHealthOf's hearts. No value when the entity
        // has no such attribute instance.
        on.expression("attributeOf", (expr, ctx) -> {
            Object target = evalExpr(node(expr.get("target")), ctx);
            if (!(target instanceof LivingEntity le)) return null;
            Attribute attr = attributeByName(str(expr.get("attribute")));
            if (attr == null) return null;
            AttributeInstance inst = le.getAttribute(attr);
            // The original's attribute expression reads
            // the BASE value (probed: a sword in hand and
            // armor worn do NOT move the read — equipment
            // modifiers are not included), symmetric with
            // the base write of setAttribute.
            return inst == null ? null : inst.getBaseValue();
        });
        // One axis of an entity's velocity (blocks/tick).
        on.expression("velocityComponentOf", (expr, ctx) -> {
            Object target = evalExpr(node(expr.get("target")), ctx);
            if (!(target instanceof Entity e)) return null;
            Vector v = e.getVelocity();
            return switch (str(expr.get("axis"))) {
                case "x" -> v.getX();
                case "y" -> v.getY();
                default -> v.getZ();
            };
        });
    }

    /** An entity type from its Skript type name ("cave spider" -> CAVE_SPIDER), or null when unknown. */
    private EntityType resolveEntityType(String typeName) {
        EntityType known = skriptEntityType(typeName);
        if (known != null) return known;
        try {
            return EntityType.valueOf(typeName.toUpperCase(Locale.ROOT).replace(' ', '_'));
        } catch (IllegalArgumentException e) {
            logger.warning("skript-ts: unknown entity type '" + typeName + "'");
            return null;
        }
    }

    /**
     * The Bukkit attribute for a validated attribute literal
     * (ext-entity wave; the API validates the name, so an
     * unknown name here yields null and the caller no-ops).
     * Drafted with Ollama (deepseek-v4.1-flash), reviewed by
     * hand against the Paper API names.
     */
    private static Attribute attributeByName(String name) {
        if (name == null) return null;
        return switch (name) {
            case "attack damage" -> Attribute.ATTACK_DAMAGE;
            case "movement speed" -> Attribute.MOVEMENT_SPEED;
            case "armor" -> Attribute.ARMOR;
            case "armor toughness" -> Attribute.ARMOR_TOUGHNESS;
            case "knockback resistance" -> Attribute.KNOCKBACK_RESISTANCE;
            case "max health" -> Attribute.MAX_HEALTH;
            case "attack speed" -> Attribute.ATTACK_SPEED;
            case "follow range" -> Attribute.FOLLOW_RANGE;
            case "scale" -> Attribute.SCALE;
            case "step height" -> Attribute.STEP_HEIGHT;
            default -> null;
        };
    }

    /** The attribute that a node names, of the entity that it targets; null if that has none. */
    private AttributeInstance attributeIn(Map<String, Object> naming, Engine.Ctx ctx) {
        Attribute attribute = attributeByName(str(naming.get("attribute")));
        return attribute != null && evalExpr(node(naming.get("target")), ctx) instanceof LivingEntity entity
                ? entity.getAttribute(attribute)
                : null;
    }

    private static NamespacedKey modifierKey(Map<String, Object> naming) {
        return new NamespacedKey("skript-ts", str(naming.get("name")));
    }

    /** Read one equipment slot (ext-entity wave). Drafted with Ollama, reviewed by hand. */
    private static ItemStack equipmentItem(EntityEquipment eq, String slot) {
        if (eq == null || slot == null) return null;
        return switch (slot) {
            case "helmet" -> eq.getHelmet();
            case "chestplate" -> eq.getChestplate();
            case "leggings" -> eq.getLeggings();
            case "boots" -> eq.getBoots();
            case "mainhand" -> eq.getItemInMainHand();
            case "offhand" -> eq.getItemInOffHand();
            default -> null;
        };
    }

    /** Write one equipment slot (ext-entity wave); a null item clears the slot. */
    private static void setEquipmentItem(EntityEquipment eq, String slot, ItemStack item) {
        if (eq == null || slot == null) return;
        switch (slot) {
            case "helmet" -> eq.setHelmet(item);
            case "chestplate" -> eq.setChestplate(item);
            case "leggings" -> eq.setLeggings(item);
            case "boots" -> eq.setBoots(item);
            case "mainhand" -> eq.setItemInMainHand(item);
            case "offhand" -> eq.setItemInOffHand(item);
            default -> {
            }
        }
    }

    /** Name an entity and show the name, or take it away and hide it with null, as the original does (probed). */
    private static void nameEntity(Entity e, Component name) {
        e.customName(name);
        e.setCustomNameVisible(name != null);
    }
}
