package net.krz.skriptts;

import net.kyori.adventure.text.Component;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.NamespacedKey;
import org.bukkit.OfflinePlayer;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.boss.BossBar;
import org.bukkit.entity.Entity;
import org.bukkit.entity.LivingEntity;
import org.bukkit.entity.Player;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static net.krz.skriptts.Items.*;
import static net.krz.skriptts.Texts.LEGACY;
import static net.krz.skriptts.Values.*;

/** Items: the handlers of its node kinds, and what only they use. */
final class ItemsFeature extends Feature {
    /** What was no model id and has been warned about. */
    private final Set<String> warnedModels = new HashSet<>();

    ItemsFeature(Engine engine) {
        super(engine);
    }

    /** The most that giveItem drops in one piece. */
    private static final int DROP_LIMIT = 64;

    @Override
    void register(Kinds on) {
        on.statement("give", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target) {
                Material mat = resolveMaterial(str(stmt.get("itemName")));
                int amount = (int) num(stmt.get("amount"));
                if (mat == null) {
                    logger.warning("skript-ts: unknown item '" + stmt.get("itemName") + "' in give effect");
                } else if (amount > 0 && (mat.isItem() || mat.isAir())) {
                    target.getInventory().addItem(new ItemStack(mat, amount));
                } else if (amount > 0) {
                    // A name with no item form (a potted plant, a wall
                    // torch, ...) cannot be built as a stack; warn and
                    // give nothing rather than throw out of the handler.
                    logger.warning("skript-ts: '" + stmt.get("itemName") + "' in give effect has no item form");
                }
            }
            cont.run();
        });
        on.statement("giveItem", (stmt, ctx, cont) -> {
            // Give an item-valued expression (phase 17): the
            // stack — meta included — is cloned into the
            // player's inventory, so later rewrites of the
            // source variable do not reach the handed-out copy
            // (and vice versa).
            //
            // Overflow (feedback B5): Inventory.addItem
            // returns the stacks that did not fit, and its
            // values already carry the un-fitted amounts
            // (toItemStack cloned the source stack above, so
            // the leftovers are safe to hand to the world
            // as-is). Drop each leftover naturally at the
            // player's location instead of discarding it —
            // discarding silently vanished items that did
            // not fit. This is intended to mirror the give
            // effect's overflow handling in the original
            // (the Skript side of this parity is pinned by
            // the coordinator's verify subset; see
            // examples/behavior/giveoverflow.behavior.ts).
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target) {
                ItemStack stack = engine.itemOf(evalExpr(node(stmt.get("item")), ctx));
                if (stack != null && !stack.getType().isAir() && stack.getAmount() > 0) {
                    Map<Integer, ItemStack> leftover = target.getInventory().addItem(stack);
                    if (!leftover.isEmpty()) {
                        Location loc = target.getLocation();
                        World world = loc.getWorld();
                        if (world != null) {
                            for (ItemStack overflow : leftover.values()) {
                                if (overflow != null
                                        && !overflow.getType().isAir()
                                        && overflow.getAmount() > 0) {
                                    // More than 99 in one piece cannot be saved and
                                    // would be gone once the chunk unloads (measured).
                                    for (int left = overflow.getAmount(); left > 0; left -= DROP_LIMIT) {
                                        world.dropItemNaturally(loc, overflow.asQuantity(Math.min(left, DROP_LIMIT)));
                                    }
                                }
                            }
                        }
                    }
                }
            }
            cont.run();
        });
        on.statement(List.of("setItemName", "setItemLore", "setItemAmount", "setItemModel"), (stmt, ctx, cont) -> {
            // Rewrite the meta of the item a scalar variable
            // holds (phase 17). The current value is
            // materialized (a bare type name becomes a stack)
            // and the rewritten stack is stored back; a
            // variable with no item value is left untouched,
            // like the text-replace statement above.
            Map<String, Object> target = node(stmt.get("target"));
            ItemStack stack = toItemStack(evalExpr(target, ctx));
            if (stack != null) {
                boolean changed = true;
                switch (kind(stmt)) {
                    case "setItemName" -> {
                        Object name = evalShown(node(stmt.get("name")), ctx);
                        if (name instanceof String s) setDisplayName(stack, s);
                        else changed = false;
                    }
                    case "setItemLore" -> {
                        List<String> lines = new ArrayList<>();
                        for (Object lineNode : list(stmt.get("lines"))) {
                            Object line = evalShown(node(lineNode), ctx);
                            if (line instanceof String s) lines.add(s);
                        }
                        setLoreLines(stack, lines);
                    }
                    case "setItemModel" ->
                            changed = setItemModel(stack, evalExpr(node(stmt.get("model")), ctx));
                    default -> { // setItemAmount
                        Object amount = evalExpr(node(stmt.get("amount")), ctx);
                        if (amount instanceof Number n) {
                            stack.setAmount(itemAmount(n));
                        } else changed = false;
                    }
                }
                if (changed) storeFor(target, ctx).set(varKey(target, ctx), stack);
            }
            cont.run();
        });
        // The player's tool (held item): the MAIN hand's
        // stack, read live — not an event value, so in a
        // block break this is the digging tool while
        // event-item is the broken block in item form. An
        // empty hand reads as the air ITEM (amount 1), NOT
        // as no value: the tool expressions were probed on
        // the real Skript to have a value whose type is air
        // for an empty hand — the deliberate contrast with
        // event-item, whose empty hand is absent. Bukkit,
        // however, reports the empty hand as an amount-0 air
        // stack, whose string form is the useless "0 airs";
        // feedback G3 asked for that form to be unified, and
        // the hand is normalized to a plain air stack here
        // (type, equality and item-parameter binding keep
        // working exactly as probed; only the amount-0
        // artifact goes away). Only a target that is not alive has
        // no value. As with event items the stack is live;
        // the meta writers clone before rewriting.
        on.expression("toolOf", (expr, ctx) -> {
            Object target = evalExpr(node(expr.get("target")), ctx);
            return target instanceof LivingEntity le && le.getEquipment() != null
                    ? normalizeHand(le.getEquipment().getItemInMainHand())
                    : null;
        });
        // The OFF hand's stack, under exactly the toolOf
        // rules above: an empty off hand is the air item
        // too, normalized the same way.
        on.expression("offHandToolOf", (expr, ctx) -> {
            Object target = evalExpr(node(expr.get("target")), ctx);
            return target instanceof LivingEntity le && le.getEquipment() != null
                    ? normalizeHand(le.getEquipment().getItemInOffHand())
                    : null;
        });
        on.expression("itemWithName", (expr, ctx) -> {
            // Materialize the base item and (re)write its
            // display name (phase 17). The text is this
            // engine's §-coded string form of Skript's
            // component name, converted at the meta boundary.
            ItemStack stack = engine.itemOf(evalExpr(node(expr.get("base")), ctx));
            Object name = evalShown(node(expr.get("name")), ctx);
            // Without a name to give, the item stays as it is (probed).
            if (stack != null && name instanceof String s) setDisplayName(stack, s);
            return stack;
        });
        on.expression("itemWithLore", (expr, ctx) -> {
            ItemStack stack = engine.itemOf(evalExpr(node(expr.get("base")), ctx));
            if (stack == null) return null;
            List<String> lines = new ArrayList<>();
            for (Object lineNode : list(expr.get("lines"))) {
                Object line = evalShown(node(lineNode), ctx);
                if (line instanceof String s) lines.add(s);
            }
            setLoreLines(stack, lines);
            return stack;
        });
        on.expression("itemWithAmount", (expr, ctx) -> {
            ItemStack stack = engine.itemOf(evalExpr(node(expr.get("base")), ctx));
            Object amount = evalExpr(node(expr.get("amount")), ctx);
            if (stack == null || !(amount instanceof Number n)) return null;
            stack.setAmount(itemAmount(n));
            return stack;
        });
        on.expression("itemWithModel", (expr, ctx) -> {
            ItemStack stack = engine.itemOf(evalExpr(node(expr.get("base")), ctx));
            Object model = evalExpr(node(expr.get("model")), ctx);
            if (stack != null) setItemModel(stack, model);
            return stack;
        });
        on.expression("nameOf", (expr, ctx) -> {
            Object target = evalExpr(node(expr.get("target")), ctx);
            if (target instanceof ItemStack stack) return displayNameOf(stack);
            if (target instanceof Inventory inv) return inventoryTitle(inv);
            if (target instanceof BossBar bar) return bar.getTitle();
            if (target instanceof OfflinePlayer op) return op.getName();
            if (target instanceof World world) return world.getName();
            if (target instanceof Entity e) {
                // The original's value for an unnamed entity is a
                // translatable component: "Cow" when sent alone, but
                // "<lang:entity.minecraft.cow>" inside a text. Here
                // it is the English name everywhere.
                Component name = e.customName();
                return name == null ? e.getName() : LEGACY.serialize(name);
            }
            return null;
        });
        on.expression("uuidOf", (expr, ctx) -> {
            // Feedback B6-3: the UUID of a player, connected or
            // not, another entity, or a world, as text.
            Object target = evalExpr(node(expr.get("target")), ctx);
            if (target instanceof OfflinePlayer op) return op.getUniqueId().toString();
            if (target instanceof Entity e) return e.getUniqueId().toString();
            return target instanceof World world ? world.getUID().toString() : null;
        });
        on.expression("loreOf", (expr, ctx) -> {
            Object target = evalExpr(node(expr.get("target")), ctx);
            return target instanceof ItemStack stack ? loreOf(stack) : null;
        });
        on.expression("amountOf", (expr, ctx) -> {
            Map<String, Object> targetNode = node(expr.get("target"));
            Object target = evalExpr(targetNode, ctx);
            if (target instanceof List<?> listValue) return (double) listValue.size();
            // An empty list has no value of its own, but an amount.
            if (target == null && kind(targetNode).endsWith("ariableList")) return 0.0;
            // A block is 1. In the original an air block is 0 or 1,
            // which changes with the server start (probed).
            if (target instanceof Block) return 1.0;
            // Also an item without meta, held as its name: 1.
            ItemStack stack = toItemStack(target);
            return stack == null ? null : (double) stack.getAmount();
        });
    }

    /**
     * Set the item_model component of a stack, or remove it when there
     * is no value or an empty text. Returns false, with a warning, when
     * the value is no valid id; the stack is unchanged then.
     */
    private boolean setItemModel(ItemStack stack, Object model) {
        NamespacedKey key = null;
        if (model != null && !"".equals(model)) {
            key = model instanceof String id ? NamespacedKey.fromString(id) : null;
            if (key == null) {
                warnModel(Texts.stringify(model));
                return false;
            }
        }
        ItemMeta meta = stack.getItemMeta();
        if (meta == null) return false; // air
        meta.setItemModel(key);
        stack.setItemMeta(meta);
        return true;
    }

    private void warnModel(String model) {
        // Past this many, silence rather than a log and a set that
        // grow without bound on arbitrary runtime strings.
        if (warnedModels.size() >= 256 || !warnedModels.add(model)) return;
        logger.warning("skript-ts: '" + model + "' is not a valid item model id, so the item keeps"
                + " the model it has (an id is like 'demo:relic', in lower case)");
    }

    @Override
    void programEnds() {
        warnedModels.clear();
    }

    /**
     * The title of an inventory for nameOf: the registry's title
     * for script-created GUIs, else a current viewer's view
     * title (Bukkit's own title for real containers — a chest
     * reads "Chest"). Nobody looks at it: no value (probed).
     */
    private String inventoryTitle(Inventory inv) {
        if (inv.getViewers().isEmpty()) return null;
        String registered = engine.guiTitles.get(inv);
        return registered != null ? registered : inv.getViewers().get(0).getOpenInventory().getTitle();
    }
}
