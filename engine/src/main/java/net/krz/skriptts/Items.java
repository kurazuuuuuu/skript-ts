package net.krz.skriptts;

import net.kyori.adventure.text.Component;
import org.bukkit.Material;
import org.bukkit.NamespacedKey;
import org.bukkit.block.Block;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.enchantments.Enchantment;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.InventoryHolder;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.inventory.meta.components.CustomModelDataComponent;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static net.krz.skriptts.Texts.*;

/** Items, materials and inventories: helpers shared by the features. */
final class Items {

    private Items() {
    }

    /**
     * Materialize an item value as a real stack: a type name (the
     * `item` expression's value) becomes a fresh stack, a stack is
     * cloned (callers may rewrite its meta freely), a block becomes
     * its item form. Anything else — including a missing value —
     * yields null.
     */
    /**
     * Normalize a hand read (toolOf / offHandToolOf): Bukkit
     * reports an empty hand as an amount-0 air stack (or, on some
     * paths, null), which stringifies as "0 airs". The hand value
     * is the air item itself (feedback G3), so an empty hand
     * becomes an {@link AirItemStack}; a real held stack passes
     * through untouched. (A plain {@code new ItemStack(AIR, 1)}
     * cannot do this: Bukkit's constructor collapses every air
     * stack onto the empty singleton, whose amount reads 0 —
     * verified live, the first G3 attempt with a plain stack
     * still printed "0 airs".)
     */
    static ItemStack normalizeHand(ItemStack stack) {
        return stack == null || stack.getType().isAir() ? new AirItemStack() : stack;
    }

    /**
     * The empty hand as an item value: an air stack that reads
     * as amount 1, so it stringifies as "air" and its type is
     * "air", while staying an ItemStack for every consumer
     * (item-parameter binding, toItemStack materialization,
     * type-bridged equality against item("air")). Only the
     * amount read is overridden; the underlying stack is
     * Bukkit's empty stack.
     */
    private static final class AirItemStack extends ItemStack {
        private static final long serialVersionUID = 1L;

        AirItemStack() {
            super(Material.AIR, 1);
        }

        @Override
        public int getAmount() {
            return 1;
        }
    }

    static ItemStack toItemStack(Object value) {
        if (value instanceof ItemStack stack) return stack.clone();
        if (value instanceof String name) {
            Material mat = resolveMaterial(name);
            return mat == null ? null : oneOf(mat);
        }
        if (value instanceof Block block) return oneOf(block.getType());
        return null;
    }

    /**
     * A bare item name as the stack it binds to at an item-typed
     * boundary (a function parameter, a plugin argument): a fresh
     * stack of one, except a bare `air`, which is the empty stack
     * of amount 0 there (probed inside functions). Null when the
     * name is no material (or has no item form).
     */
    static ItemStack itemNameStack(String name) {
        Material material = resolveMaterial(name);
        if (material == null) return null;
        return material.isAir() ? new ItemStack(material) : toItemStack(name);
    }

    private static ItemStack oneOf(Material material) {
        if (material.isAir()) return new AirItemStack();
        // A material with no item form (a potted plant, a wall torch,
        // fire, ...) has no stack to build: `new ItemStack` would throw
        // for it, so the value is absent instead (the same rule the
        // break event-item follows, probed against Skript 2.17.1).
        return material.isItem() ? new ItemStack(material, 1) : null;
    }

    /**
     * A block's material in item form, or no value when the material has
     * no item form (potted plants, wall torches, fire, filled cauldrons,
     * redstone wire, ... — probed against the real Skript 2.17.1: those
     * breaks report no event-item at all, never a mapped item like the
     * torch of a wall torch). Never throws: it runs while an event's
     * context is assembled, where an exception would keep every
     * handler — cancellation included — from running.
     */
    static ItemStack blockItem(Material material) {
        return material.isItem() ? new ItemStack(material, 1) : null;
    }

    /**
     * An item's new amount: the original leaves off the fraction,
     * and has nothing below 0 (probed).
     */
    static int itemAmount(Number amount) {
        return Math.max(0, (int) amount.doubleValue());
    }

    /** Write a display name (a §-coded string) onto a stack's meta. */
    static void setDisplayName(ItemStack stack, String name) {
        ItemMeta meta = stack.getItemMeta();
        if (meta == null) return;
        meta.displayName(LEGACY.deserialize(name));
        stack.setItemMeta(meta);
    }

    /** The custom display name of a stack as a §-coded string, or null when it has none. */
    static String displayNameOf(ItemStack stack) {
        ItemMeta meta = stack.getItemMeta();
        if (meta == null || !meta.hasDisplayName()) return null;
        Component name = meta.displayName();
        return name == null ? null : LEGACY.serialize(name);
    }

    /** Replace a stack's lore with the given §-coded lines. */
    static void setLoreLines(ItemStack stack, List<String> lines) {
        ItemMeta meta = stack.getItemMeta();
        if (meta == null) return;
        List<Component> lore = new ArrayList<>();
        for (String line : lines) lore.add(LEGACY.deserialize(line));
        meta.lore(lore);
        stack.setItemMeta(meta);
    }

    /** A stack's lore lines as §-coded strings (a list value), or null when it has no lore. */
    static Object loreOf(ItemStack stack) {
        ItemMeta meta = stack.getItemMeta();
        if (meta == null || !meta.hasLore()) return null;
        List<Component> lore = meta.lore();
        if (lore == null || lore.isEmpty()) return null;
        List<Object> lines = new ArrayList<>();
        for (Component line : lore) lines.add(LEGACY.serialize(line));
        return lines;
    }

    /**
     * Meta compatibility of two stacks under Skript's item
     * equality (probed against the real Skript 2.17.1): the
     * comparison is directional — the right stack is a
     * pattern whose specified fields the left stack must
     * match exactly, as noted inline (names compare
     * case-sensitively, in their §-coded form). The phase-17
     * summary of this rule as symmetric both-carry was
     * corrected by the phase-28 direction probes (p16/p17).
     * The item model and the first CustomModelData float
     * follow the same directional rule (RP-2 fields).
     */
    static boolean metaCompatible(ItemStack a, ItemStack b) {
        // The comparison is DIRECTIONAL (probed p16/p17,
        // correcting the phase-17/28 both-carry summary): the
        // right stack acts as a pattern — every meta field it
        // specifies must be matched exactly by the left stack,
        // and a field it does not specify leaves the left stack
        // free. So an enchanted stack "is" a plain one (the
        // pattern specifies nothing), a plain stack is NOT an
        // enchanted one, and when the pattern is enchanted the
        // left stack's enchantment set must equal it exactly
        // (extra enchantments on the left fail too). The same
        // holds for the name and the lore: the pattern's name,
        // when present, must equal the left stack's.
        String bName = displayNameOf(b);
        if (bName != null && !bName.equals(displayNameOf(a))) return false;
        Object bLore = loreOf(b);
        if (bLore instanceof List<?> bl && !bl.equals(loreOf(a))) return false;
        Map<String, Integer> bEnch = enchantmentMap(b);
        if (!bEnch.isEmpty() && !bEnch.equals(enchantmentMap(a))) return false;
        // The item model and the first CustomModelData float join
        // the same directional rule (RP-2 fields, restated under
        // the phase-28 correction): each decides only when the
        // pattern (the right stack) specifies it.
        String bModel = itemModelStringOf(b);
        if (bModel != null && !bModel.equals(itemModelStringOf(a))) return false;
        Float bCmd = cmdFirstFloat(b);
        if (bCmd != null && !bCmd.equals(cmdFirstFloat(a))) return false;
        return true;
    }

    /** The stack's item_model component as a `ns:path` string, or null when unset. */
    static String itemModelStringOf(ItemStack stack) {
        if (stack == null) return null;
        ItemMeta meta = stack.getItemMeta();
        if (meta != null && meta.hasItemModel()) {
            NamespacedKey model = meta.getItemModel();
            return model != null ? model.toString() : null;
        }
        return null;
    }

    /** The stack's first CustomModelData float, or null when it carries none. */
    static Float cmdFirstFloat(ItemStack stack) {
        if (stack == null) return null;
        ItemMeta meta = stack.getItemMeta();
        if (meta == null) return null;
        CustomModelDataComponent component = meta.getCustomModelDataComponent();
        if (component == null) return null;
        List<Float> floats = component.getFloats();
        if (floats == null || floats.isEmpty()) return null;
        return floats.get(0);
    }

    /**
     * Merge similarity for the slot / inventory add forms
     * (phase 28, probed): same material, and each of name, lore
     * and enchantments decides only when BOTH stacks carry it.
     * Unlike metaCompatible, a one-sided enchantment never
     * blocks a merge (the slot stack simply keeps its own meta
     * and grows).
     */
    static boolean stacksSimilarForMerge(ItemStack slotStack, ItemStack added) {
        if (slotStack.getType() != added.getType()) return false;
        String aName = displayNameOf(slotStack);
        String bName = displayNameOf(added);
        if (aName != null && bName != null && !aName.equals(bName)) return false;
        Object aLore = loreOf(slotStack);
        Object bLore = loreOf(added);
        if (aLore instanceof List<?> al && bLore instanceof List<?> bl && !al.equals(bl)) return false;
        Map<String, Integer> aEnch = enchantmentMap(slotStack);
        Map<String, Integer> bEnch = enchantmentMap(added);
        return aEnch.isEmpty() || bEnch.isEmpty() || aEnch.equals(bEnch);
    }

    /** A stack's enchantments as registry key ("sharpness") → level, in meta order. */
    static Map<String, Integer> enchantmentMap(ItemStack stack) {
        Map<String, Integer> map = new LinkedHashMap<>();
        ItemMeta meta = stack.getItemMeta();
        if (meta == null) return map;
        for (Map.Entry<Enchantment, Integer> e : meta.getEnchants().entrySet()) {
            map.put(e.getKey().getKey().getKey(), e.getValue());
        }
        return map;
    }

    /**
     * The inventory an expression value addresses: an inventory
     * itself, a connected player's own (Skript's slot forms accept
     * a player directly: "slot 0 of player"), or that of an entity
     * or a block that has one, such as a villager, a minecart with
     * a chest, a horse, or a chest (both halves of a double one).
     * A player who left has none, whatever their object still
     * holds. All probed.
     */
    static Inventory asInventory(Object value) {
        if (value instanceof Inventory inv) return inv;
        if (value instanceof Player p) return p.isOnline() ? p.getInventory() : null;
        if (value instanceof Entity e) return e instanceof InventoryHolder holder ? holder.getInventory() : null;
        if (value instanceof Block b) return b.getState(false) instanceof InventoryHolder holder ? holder.getInventory() : null;
        return null;
    }

    /**
     * The inventory that adding or removing items changes: that of
     * {@link #asInventory}, except that the original leaves the
     * ones of entities and blocks alone there, but for a player
     * (probed; their slots can be written). Of a double chest the
     * original changes only the half that was not named; the
     * builders do not accept blocks, so that is not reproduced.
     */
    static Inventory changeableInventory(Object value) {
        return value instanceof Inventory || value instanceof Player ? asInventory(value) : null;
    }

    /** The stacks to count in: of an inventory, or inside an item (contentsOf). */
    static ItemStack[] stacksIn(Object value) {
        if (value instanceof List<?> items) {
            return items.stream().filter(ItemStack.class::isInstance).toArray(ItemStack[]::new);
        }
        Inventory inv = asInventory(value);
        return inv == null ? null : inv.getContents();
    }

    /**
     * Count the items in an inventory matching a pattern under
     * the original's directional item match (probed against the
     * real Skript 2.17.1): the stack's type must equal the
     * pattern's and the pattern's specified meta must match
     * exactly (metaCompatible). A player inventory's contents
     * include armor and the offhand, as the original's count
     * does.
     */
    static int countMatching(ItemStack[] stacks, ItemStack pattern) {
        int total = 0;
        for (ItemStack stack : stacks) {
            if (stack == null || stack.getType().isAir()) continue;
            if (stack.getType() == pattern.getType() && metaCompatible(stack, pattern)) {
                total += stack.getAmount();
            }
        }
        return total;
    }

    /** Whether the stacks hold as many of an item as it has. Nobody has air (probed). */
    static boolean holds(ItemStack[] stacks, ItemStack pattern) {
        return stacks != null
                && pattern != null
                && !pattern.getType().isAir()
                && countMatching(stacks, pattern) >= Math.max(0, pattern.getAmount());
    }

    /** Whether a stack is one item without anything of its own, as a name written with item() is. */
    static boolean isPlainItem(ItemStack stack) {
        // An empty hand is none of the item.
        return !(stack instanceof AirItemStack)
                && stack.getAmount() == 1
                && metaCompatible(new ItemStack(stack.getType()), stack);
    }

    static Material resolveMaterial(String itemName) {
        if (itemName == null) return null;
        Material m = Material.matchMaterial(itemName.trim());
        if (m != null) return m;
        try {
            return Material.valueOf(itemName.trim().replace(' ', '_').toUpperCase());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    /**
     * Normalize an event's item value. Bukkit is inconsistent about
     * empty hands: the inventory reports an air stack while the
     * interact event reports null. Scripts see one rule — an empty
     * hand means the event has no item value at all, matching the
     * real Skript (verified live: a click with an empty hand reads
     * its event-item as <none>, not "air").
     */
    static ItemStack normalizeItem(ItemStack item) {
        return item == null || item.getType().isAir() ? null : item;
    }
}
