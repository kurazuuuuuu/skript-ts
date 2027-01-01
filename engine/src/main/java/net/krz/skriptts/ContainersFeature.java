package net.krz.skriptts;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import org.bukkit.block.Container;
import org.bukkit.entity.Player;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.BlockStateMeta;
import org.bukkit.inventory.meta.BundleMeta;
import org.bukkit.inventory.meta.ItemMeta;

import static net.krz.skriptts.Items.*;
import static net.krz.skriptts.Values.*;

/** Ender chests, the items of an inventory as a list, and what is inside bundles and shulker boxes. */
final class ContainersFeature extends Feature {
    ContainersFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        // Also of a player who has left, as in Skript (probed).
        on.expression("enderChestOf", (expr, ctx) ->
                evalExpr(node(expr.get("target")), ctx) instanceof Player player ? player.getEnderChest() : null);
        on.expression("itemsIn", (expr, ctx) -> {
            Inventory inv = asInventory(evalExpr(node(expr.get("inventory")), ctx));
            List<ItemStack> items = inv == null ? List.of() : stacks(Stream.of(inv.getContents()));
            // Like every empty list: no value, which prints as <none>.
            return items.isEmpty() ? null : items;
        });
        on.expression("contentsOf", (expr, ctx) -> {
            ItemStack item = toItemStack(evalExpr(node(expr.get("item")), ctx));
            if (item == null) return null;
            List<ItemStack> inside = contents(item);
            // Like itemsIn: nothing inside is no value, so no
            // comparison over it can pass vacuously (issue #235).
            return inside.isEmpty() ? null : inside;
        });
        on.expression("withContents", (expr, ctx) -> {
            ItemStack item = toItemStack(evalExpr(node(expr.get("base")), ctx));
            List<Object> values = new ArrayList<>();
            if (expr.get("list") != null) {
                if (evalExpr(node(expr.get("list")), ctx) instanceof List<?> list) values.addAll(list);
            } else {
                for (Object part : (List<?>) expr.get("items")) values.add(evalExpr(node(part), ctx));
            }
            return item == null ? null : withContents(item, stacks(values.stream().map(Items::toItemStack)));
        });
    }

    /** Copies of the stacks, without the empty ones: a script may keep them. */
    private static List<ItemStack> stacks(Stream<ItemStack> stacks) {
        return stacks.filter(stack -> normalizeItem(stack) != null).map(ItemStack::clone).toList();
    }

    private static List<ItemStack> contents(ItemStack item) {
        ItemMeta meta = item.getItemMeta();
        if (meta instanceof BundleMeta bundle) return stacks(bundle.getItems().stream());
        if (meta instanceof BlockStateMeta block && block.hasBlockState()
                && block.getBlockState() instanceof Container container) {
            return stacks(Stream.of(container.getSnapshotInventory().getContents()));
        }
        return List.of();
    }

    /** The item with other contents, or the item as it is when it cannot hold any. Whatever does not fit is left out. */
    private static ItemStack withContents(ItemStack item, List<ItemStack> contents) {
        ItemMeta meta = item.getItemMeta();
        if (meta instanceof BundleMeta bundle) {
            bundle.setItems(contents);
        } else if (meta instanceof BlockStateMeta block && block.getBlockState() instanceof Container container) {
            Inventory inside = container.getSnapshotInventory();
            inside.clear();
            for (int slot = 0; slot < Math.min(contents.size(), inside.getSize()); slot++) {
                inside.setItem(slot, contents.get(slot));
            }
            block.setBlockState(container);
        } else {
            return item;
        }
        item.setItemMeta(meta);
        return item;
    }
}
