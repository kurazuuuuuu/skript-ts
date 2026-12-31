package net.krz.skriptts;

import org.bukkit.NamespacedKey;
import org.bukkit.Registry;
import org.bukkit.enchantments.Enchantment;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static net.krz.skriptts.Items.*;
import static net.krz.skriptts.Values.*;

/** Enchantments: the handlers of its node kinds, and what only they use. */
final class EnchantmentsFeature extends Feature {
    EnchantmentsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("enchantItem", (stmt, ctx, cont) -> {
            // The enchant effect on a variable's item
            // (phase 28), mirroring the setItemName family:
            // materialize, apply, store back; a variable
            // with no item value is left untouched.
            Map<String, Object> target = node(stmt.get("target"));
            ItemStack stack = toItemStack(evalExpr(target, ctx));
            if (stack != null
                    && stmt.get("enchant") instanceof String name
                    && stmt.get("level") instanceof Number n) {
                applyEnchantment(stack, name, n.intValue());
                storeFor(target, ctx).set(varKey(target, ctx), stack);
            }
            cont.run();
        });
        on.statement("enchantSlot", (stmt, ctx, cont) -> {
            // The enchant effect on a slot's item (phase 28).
            Inventory inv = asInventory(evalExpr(node(stmt.get("inventory")), ctx));
            Object slot = evalExpr(node(stmt.get("slot")), ctx);
            if (inv != null && slot instanceof Number n
                    && stmt.get("enchant") instanceof String name
                    && stmt.get("level") instanceof Number lvl) {
                int index = (int) Math.round(n.doubleValue());
                if (index >= 0 && index < inv.getSize()) {
                    ItemStack stack = inv.getItem(index);
                    if (stack != null && !stack.getType().isAir()) {
                        ItemStack enchanted = stack.clone();
                        applyEnchantment(enchanted, name, lvl.intValue());
                        inv.setItem(index, enchanted);
                    }
                }
            }
            cont.run();
        });
        on.expression("itemWithEnchantment", (expr, ctx) -> {
            ItemStack stack = toItemStack(evalExpr(node(expr.get("base")), ctx));
            if (stack == null) return null;
            if (expr.get("enchant") instanceof String name && expr.get("level") instanceof Number n) {
                applyEnchantment(stack, name, n.intValue());
            }
            return stack;
        });
        on.expression("enchantmentLevelOf", (expr, ctx) -> {
            ItemStack stack = toItemStack(evalExpr(node(expr.get("target")), ctx));
            if (stack == null || !(expr.get("enchant") instanceof String name)) return null;
            int level = enchantmentLevel(stack, name);
            return level <= 0 ? null : (double) level;
        });
        on.expression("enchantmentsOf", (expr, ctx) -> {
            ItemStack stack = toItemStack(evalExpr(node(expr.get("target")), ctx));
            return stack == null ? null : enchantmentsTextList(stack);
        });
    }

    /** Resolve a space-form enchantment name ("fire aspect") to the registry entry, or null. */
    private static Enchantment resolveEnchantment(String name) {
        String key = name.trim().toLowerCase(Locale.ROOT).replace(' ', '_');
        return Registry.ENCHANTMENT.get(NamespacedKey.minecraft(key));
    }

    /**
     * Apply an enchantment the way the original does (phase 28):
     * restrictions ignored (incompatible enchantments and levels
     * above the vanilla cap apply), and level 0 removes the
     * enchantment (the original treats it as absent).
     */
    private static void applyEnchantment(ItemStack stack, String name, int level) {
        Enchantment ench = resolveEnchantment(name);
        if (ench == null) return;
        ItemMeta meta = stack.getItemMeta();
        if (meta == null) return;
        if (level <= 0) meta.removeEnchant(ench);
        else meta.addEnchant(ench, level, true);
        stack.setItemMeta(meta);
    }

    /** The level of an enchantment on a stack (0 when absent). */
    private static int enchantmentLevel(ItemStack stack, String name) {
        Enchantment ench = resolveEnchantment(name);
        if (ench == null) return 0;
        ItemMeta meta = stack.getItemMeta();
        return meta == null ? 0 : meta.getEnchantLevel(ench);
    }

    /**
     * An enchantment key's print form (phase 28, probed): the
     * key in words, except the two curses, which the original
     * prints as "curse of binding" / "curse of vanishing".
     */
    private static String enchantmentPrintName(String key) {
        if ("binding_curse".equals(key)) return "curse of binding";
        if ("vanishing_curse".equals(key)) return "curse of vanishing";
        return key.replace('_', ' ');
    }

    /** A stack's enchantments as print-form texts ("sharpness 5"), or null when it has none. */
    private static Object enchantmentsTextList(ItemStack stack) {
        Map<String, Integer> ench = enchantmentMap(stack);
        if (ench.isEmpty()) return null;
        List<Object> lines = new ArrayList<>();
        for (Map.Entry<String, Integer> e : ench.entrySet()) {
            lines.add(enchantmentPrintName(e.getKey()) + " " + e.getValue());
        }
        return lines;
    }
}
