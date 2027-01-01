package net.krz.skriptts;

import net.krz.skriptts.Engine.SlotRef;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.inventory.ClickType;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.inventory.InventoryCloseEvent;
import org.bukkit.event.inventory.InventoryDragEvent;
import org.bukkit.event.inventory.InventoryType;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.PlayerInventory;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static net.krz.skriptts.Items.*;
import static net.krz.skriptts.Texts.*;
import static net.krz.skriptts.Values.*;

/** Inventories: the handlers of its node kinds, the server events it fires, and what only they use. */
final class InventoriesFeature extends Feature implements Listener {
    InventoriesFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement(List.of("removeItem", "removeAllItems"), (stmt, ctx, cont) -> {
            // Inventory operations (feedback lane D): remove
            // matching items in slot order under the
            // directional meta match. removeItem takes up to
            // the pattern's amount (partial on a shortfall,
            // as probed); removeAllItems takes everything.
            Inventory inv = changeableInventory(evalExpr(node(stmt.get("target")), ctx));
            ItemStack pattern = toItemStack(evalExpr(node(stmt.get("item")), ctx));
            if (inv != null && pattern != null) {
                int amount =
                        "removeAllItems".equals(kind(stmt))
                                ? Integer.MAX_VALUE
                                : Math.max(0, pattern.getAmount());
                removeMatching(inv, pattern, amount);
            }
            cont.run();
        });
        on.statement("setSlot", (stmt, ctx, cont) -> {
            // Write an item into one slot of an inventory
            // (phase 17). A valueless item (or an air item)
            // clears the slot; the stack is cloned so the
            // variable that produced it keeps its own copy.
            Inventory inv = asInventory(evalExpr(node(stmt.get("inventory")), ctx));
            Object slot = evalExpr(node(stmt.get("slot")), ctx);
            if (inv != null && slot instanceof Number n) {
                int index = (int) Math.round(n.doubleValue());
                if (index >= 0 && index < inv.getSize()) {
                    ItemStack stack = toItemStack(evalExpr(node(stmt.get("item")), ctx));
                    inv.setItem(index, stack == null || stack.getType().isAir() ? null : stack);
                }
            }
            cont.run();
        });
        on.statement("addToSlot", (stmt, ctx, cont) -> {
            // Merge an item into one slot (phase 28; probed
            // against the original): an empty slot is set
            // with the incoming amount — capped at 99 for
            // chest-like inventories, uncapped for a player
            // inventory (probed p14/p15: the original places
            // 100, even 200, into an empty player slot but
            // only 99 into a chest slot); the set path may
            // exceed the material max. An occupied slot
            // merges when the stacks are similar under the
            // merge rule, capped at the material max — which
            // can shrink an over-max stack to the max;
            // anything else is silently dropped.
            Inventory inv = asInventory(evalExpr(node(stmt.get("inventory")), ctx));
            Object slot = evalExpr(node(stmt.get("slot")), ctx);
            ItemStack incoming = toItemStack(evalExpr(node(stmt.get("item")), ctx));
            if (inv != null && slot instanceof Number n && incoming != null && !incoming.getType().isAir()) {
                int index = (int) Math.round(n.doubleValue());
                if (index >= 0 && index < inv.getSize()) {
                    int addAmount = inv instanceof PlayerInventory
                            ? incoming.getAmount()
                            : Math.min(incoming.getAmount(), 99);
                    ItemStack existing = inv.getItem(index);
                    if (existing == null || existing.getType().isAir()) {
                        ItemStack placed = incoming.clone();
                        placed.setAmount(addAmount);
                        inv.setItem(index, placed);
                    } else if (stacksSimilarForMerge(existing, incoming)) {
                        ItemStack merged = existing.clone();
                        merged.setAmount(Math.min(
                                merged.getAmount() + addAmount,
                                merged.getType().getMaxStackSize()));
                        inv.setItem(index, merged);
                    }
                }
            }
            cont.run();
        });
        on.statement("removeFromSlot", (stmt, ctx, cont) -> {
            // Subtract an item from one slot (phase 28):
            // matching is by material only (meta is ignored
            // on both sides); reaching zero clears the slot.
            Inventory inv = asInventory(evalExpr(node(stmt.get("inventory")), ctx));
            Object slot = evalExpr(node(stmt.get("slot")), ctx);
            ItemStack operand = toItemStack(evalExpr(node(stmt.get("item")), ctx));
            if (inv != null && slot instanceof Number n && operand != null && !operand.getType().isAir()) {
                int index = (int) Math.round(n.doubleValue());
                if (index >= 0 && index < inv.getSize()) {
                    ItemStack existing = inv.getItem(index);
                    if (existing != null && !existing.getType().isAir()
                            && existing.getType() == operand.getType()) {
                        int remaining = existing.getAmount()
                                - Math.min(operand.getAmount(), existing.getAmount());
                        if (remaining <= 0) {
                            inv.setItem(index, null);
                        } else {
                            ItemStack reduced = existing.clone();
                            reduced.setAmount(remaining);
                            inv.setItem(index, reduced);
                        }
                    }
                }
            }
            cont.run();
        });
        on.statement("addToInventory", (stmt, ctx, cont) -> {
            // Add an item to a whole inventory (phase 28):
            // merge similar partial stacks in slot order,
            // then fill empty slots at the material max; the
            // remainder is silently dropped.
            Inventory inv = changeableInventory(evalExpr(node(stmt.get("inventory")), ctx));
            ItemStack incoming = toItemStack(evalExpr(node(stmt.get("item")), ctx));
            if (inv != null && incoming != null && !incoming.getType().isAir()) {
                int remaining = incoming.getAmount();
                int max = incoming.getType().getMaxStackSize();
                for (int i = 0; i < inv.getSize() && remaining > 0; i++) {
                    ItemStack existing = inv.getItem(i);
                    if (existing == null || existing.getType().isAir()) continue;
                    if (!stacksSimilarForMerge(existing, incoming)) continue;
                    int room = existing.getType().getMaxStackSize() - existing.getAmount();
                    if (room <= 0) continue;
                    int moved = Math.min(remaining, room);
                    ItemStack merged = existing.clone();
                    merged.setAmount(existing.getAmount() + moved);
                    inv.setItem(i, merged);
                    remaining -= moved;
                }
                for (int i = 0; i < inv.getSize() && remaining > 0; i++) {
                    ItemStack existing = inv.getItem(i);
                    if (existing != null && !existing.getType().isAir()) continue;
                    int moved = Math.min(remaining, max);
                    ItemStack placed = incoming.clone();
                    placed.setAmount(moved);
                    inv.setItem(i, placed);
                    remaining -= moved;
                }
            }
            cont.run();
        });
        on.statement("removeFromInventory", (stmt, ctx, cont) -> {
            // Subtract an item from a whole inventory
            // (phase 28), by material only, in slot order.
            Inventory inv = changeableInventory(evalExpr(node(stmt.get("inventory")), ctx));
            ItemStack operand = toItemStack(evalExpr(node(stmt.get("item")), ctx));
            if (inv != null && operand != null && !operand.getType().isAir()) {
                int remaining = operand.getAmount();
                for (int i = 0; i < inv.getSize() && remaining > 0; i++) {
                    ItemStack existing = inv.getItem(i);
                    if (existing == null || existing.getType().isAir()
                            || existing.getType() != operand.getType()) continue;
                    int removed = Math.min(remaining, existing.getAmount());
                    int left = existing.getAmount() - removed;
                    if (left <= 0) {
                        inv.setItem(i, null);
                    } else {
                        ItemStack reduced = existing.clone();
                        reduced.setAmount(left);
                        inv.setItem(i, reduced);
                    }
                    remaining -= removed;
                }
            }
            cont.run();
        });
        on.statement("setCursorItem", (stmt, ctx, cont) -> {
            // Replace a player's cursor item (phase 28,
            // engine-only: the original has no cursor
            // syntax). Inside a click / drag event the
            // replacement is applied as the event
            // completes, one tick later: the event's own
            // cursor setter does not survive the click's
            // resolution on Paper (probed in phase 28 —
            // the server sent set_cursor_item for the
            // replacement, then a window resync whose
            // carried item was the vanilla click outcome,
            // so the next click saw an empty cursor).
            // Anywhere else the player's cursor is set
            // directly. A valueless or air item clears.
            ItemStack stack = toItemStack(evalExpr(node(stmt.get("item")), ctx));
            ItemStack replacement = stack == null || stack.getType().isAir() ? null : stack;
            if (ctx.cancellable instanceof InventoryClickEvent clickEvent) {
                if (clickEvent.getWhoClicked() instanceof Player who) {
                    if (engine.delayHost == null) {
                        logger.warning("skript-ts: setCursorItem in a click event without a delay host installed");
                    } else {
                        engine.delayHost.runLater(1, () -> who.setItemOnCursor(replacement));
                    }
                }
            } else if (ctx.cancellable instanceof InventoryDragEvent dragEvent) {
                if (dragEvent.getWhoClicked() instanceof Player who) {
                    if (engine.delayHost == null) {
                        logger.warning("skript-ts: setCursorItem in a drag event without a delay host installed");
                    } else {
                        engine.delayHost.runLater(1, () -> who.setItemOnCursor(replacement));
                    }
                }
            } else if (evalExpr(node(stmt.get("target")), ctx) instanceof Player player) {
                player.setItemOnCursor(replacement);
            }
            cont.run();
        });
        on.statement("openInventory", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target) {
                Inventory inv = asInventory(evalExpr(node(stmt.get("inventory")), ctx));
                try {
                    if (inv != null) target.openInventory(inv);
                } catch (IllegalArgumentException e) {
                    // Some inventories, a villager's own for one, have no screen.
                    logger.warning("skript-ts: openInventory: " + e.getMessage());
                }
            }
            cont.run();
        });
        on.statement("openGui", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target) {
                Object rows = evalExpr(node(stmt.get("rows")), ctx);
                Object title = stmt.get("title") == null ? null : evalExpr(node(stmt.get("title")), ctx);
                Inventory inv = createChestInventory(
                        rows instanceof Number n ? n.doubleValue() : 3,
                        title instanceof String s ? s : null);
                target.openInventory(inv);
            }
            cont.run();
        });
        on.statement("openGuiTagged", (stmt, ctx, cont) -> {
            // GUI identity (feedback B3): like openGui, but
            // the fresh inventory is registered under the
            // statement's guiId, so inventory events can
            // recognize it by id (guiEventIs / guiEventId)
            // rather than by its spoofable title.
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target) {
                Object rows = evalExpr(node(stmt.get("rows")), ctx);
                Object title = stmt.get("title") == null ? null : evalExpr(node(stmt.get("title")), ctx);
                Inventory inv = createChestInventory(
                        rows instanceof Number n ? n.doubleValue() : 3,
                        title instanceof String s ? s : null);
                String guiId = str(stmt.get("guiId"));
                if (guiId != null) engine.guiIds.put(inv, guiId);
                target.openInventory(inv);
            }
            cont.run();
        });
        on.statement("closeInventory", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target) {
                target.closeInventory();
            }
            cont.run();
        });
        // Inventory operations (feedback lane D): has counts
        // matching stacks (directional meta match, armor and
        // offhand included for players) against the pattern's
        // amount; can hold compares the exact-similarity
        // storage capacity with the pattern's amount. Both
        // mirror the probed Skript 2.17.1 semantics.
        on.condition("hasItem", (cond, ctx) -> {
            ItemStack[] stacks = stacksIn(node(cond.get("target")), ctx);
            ItemStack pattern = toItemStack(evalExpr(node(cond.get("item")), ctx));
            // Nobody has air (probed).
            return stacks != null
                    && pattern != null
                    && !pattern.getType().isAir()
                    && countMatching(stacks, pattern) >= Math.max(0, pattern.getAmount());
        });
        on.condition("canHoldItem", (cond, ctx) -> {
            Inventory inv = asInventory(evalExpr(node(cond.get("target")), ctx));
            ItemStack pattern = toItemStack(evalExpr(node(cond.get("item")), ctx));
            // What a player looks at with nothing open holds nothing (probed).
            return inv != null
                    && pattern != null
                    && (inv.getType() != InventoryType.CRAFTING || pattern.getType().isAir())
                    && storageCapacity(inv, pattern) >= Math.max(0, pattern.getAmount());
        });
        on.condition("guiEventIs", (cond, ctx) -> {
            // GUI identity (feedback B3): the event inventory's
            // registered id, packed into the context by the
            // inventory listeners, equals the handle's id. A
            // context with no registered id (any other event,
            // an untagged or foreign inventory) never matches.
            String guiId = str(cond.get("guiId"));
            return guiId != null && guiId.equals(ctx.guiEventId);
        });
        on.expression("eventInventory", (expr, ctx) -> ctx.eventInventory);
        on.expression("guiEventId", (expr, ctx) -> ctx.guiEventId);
        on.expression("clickedSlotIndex", (expr, ctx) -> ctx.clickedSlot);
        on.expression("clickedRawSlotIndex", (expr, ctx) -> ctx.clickedRawSlot);
        on.expression("draggedSlots", (expr, ctx) -> ctx.draggedSlots);
        on.expression("slotIndexOf", (expr, ctx) -> {
            Object target = evalExpr(node(expr.get("target")), ctx);
            return target instanceof SlotRef ref ? (double) ref.index : null;
        });
        on.expression("clickedClickType", (expr, ctx) -> ctx.clickType);
        on.expression("eventCursor", (expr, ctx) -> ctx.cursorItem);
        // Inventory operations (feedback lane D): the count
        // of matching items in a target inventory, and the
        // engine-only free-space count (the original has no
        // expression for it). The count is 0 when the target
        // has no inventory or either has no value (probed).
        on.expression("itemCountIn", (expr, ctx) -> {
            ItemStack[] stacks = stacksIn(node(expr.get("target")), ctx);
            ItemStack pattern = toItemStack(evalExpr(node(expr.get("item")), ctx));
            return stacks == null || pattern == null ? 0.0 : (double) countMatching(stacks, pattern);
        });
        on.expression("freeSpaceFor", (expr, ctx) -> {
            Inventory inv = asInventory(evalExpr(node(expr.get("target")), ctx));
            ItemStack pattern = toItemStack(evalExpr(node(expr.get("item")), ctx));
            return inv == null || pattern == null ? null : (double) storageCapacity(inv, pattern);
        });
        on.expression("chestInventory", (expr, ctx) -> {
            Object rows = evalExpr(node(expr.get("rows")), ctx);
            Object title = expr.get("title") == null ? null : evalExpr(node(expr.get("title")), ctx);
            return createChestInventory(
                    rows instanceof Number n ? n.doubleValue() : 3,
                    title instanceof String s ? s : null);
        });
        on.expression("currentInventory", (expr, ctx) -> {
            Object target = evalExpr(node(expr.get("target")), ctx);
            return target instanceof Player p ? p.getOpenInventory().getTopInventory() : null;
        });
        on.expression("slotItem", (expr, ctx) -> {
            Inventory inv = asInventory(evalExpr(node(expr.get("inventory")), ctx));
            Object slot = evalExpr(node(expr.get("slot")), ctx);
            if (inv == null || !(slot instanceof Number n)) return null;
            int index = (int) Math.round(n.doubleValue());
            if (index < 0 || index >= inv.getSize()) return null;
            ItemStack stack = inv.getItem(index);
            // An in-range empty slot reads as an air item of
            // amount 0 in the original (phase 28 probe: the
            // slot expression is set, its type is air, its
            // amount is 0 — not no value). Slice 1 yielded no
            // value here, which diverged from the .sk path;
            // corrected to match the original.
            return stack == null ? new ItemStack(Material.AIR, 0) : stack.clone();
        });
    }

    /** The stacks to count in: of an inventory, or inside an item (contentsOf). Skript finds none in a list variable (probed). */
    private ItemStack[] stacksIn(Map<String, Object> target, Engine.Ctx ctx) {
        Object value = evalExpr(target, ctx);
        if ("contentsOf".equals(kind(target)) && value instanceof List<?> items) {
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
    private static int countMatching(ItemStack[] stacks, ItemStack pattern) {
        int total = 0;
        for (ItemStack stack : stacks) {
            if (stack == null || stack.getType().isAir()) continue;
            if (stack.getType() == pattern.getType() && metaCompatible(stack, pattern)) {
                total += stack.getAmount();
            }
        }
        return total;
    }

    /**
     * How many more of the pattern fit into an inventory's
     * storage slots under the original's can-hold rule (probed):
     * an empty slot fits a full max-size stack of the pattern's
     * material; a slot holding a stack exactly similar to the
     * pattern (Bukkit isSimilar — meta equal BOTH ways, unlike
     * the directional counting match) fits the room left in that
     * stack; anything else fits nothing. Player inventories
     * count their 36 storage slots only — armor and the offhand
     * are excluded, as in the original.
     */
    private static int storageCapacity(Inventory inv, ItemStack pattern) {
        ItemStack[] slots =
                inv instanceof PlayerInventory pi ? pi.getStorageContents() : inv.getContents();
        int max = pattern.getType().getMaxStackSize();
        int total = 0;
        for (ItemStack stack : slots) {
            if (stack == null || stack.getType().isAir()) {
                total += max;
            } else if (stack.isSimilar(pattern)) {
                total += Math.max(0, max - stack.getAmount());
            }
        }
        return total;
    }

    /**
     * Remove up to `amount` items matching the pattern, walking
     * the slots in inventory order (a player: main storage, then
     * armor, then the offhand). The original's remove is partial
     * (probed): a shortfall removes what exists and silently
     * skips the rest.
     */
    private static void removeMatching(Inventory inv, ItemStack pattern, int amount) {
        int remaining = amount;
        ItemStack[] contents = inv.getContents();
        for (int i = 0; i < contents.length && remaining > 0; i++) {
            ItemStack stack = contents[i];
            if (stack == null || stack.getType().isAir()) continue;
            if (stack.getType() != pattern.getType() || !metaCompatible(stack, pattern)) continue;
            int take = Math.min(remaining, stack.getAmount());
            remaining -= take;
            if (take >= stack.getAmount()) {
                inv.setItem(i, null);
            } else {
                ItemStack rest = stack.clone();
                rest.setAmount(stack.getAmount() - take);
                inv.setItem(i, rest);
            }
        }
    }

    /**
     * A fresh virtual chest inventory with the given row count
     * (clamped to 1..6, as Bukkit chest sizes are multiples of 9
     * up to 54) and title. The title is remembered in the
     * registry so nameOf can read it while nobody is viewing.
     */
    private Inventory createChestInventory(double rows, String title) {
        int clamped = (int) Math.max(1, Math.min(6, Math.round(rows)));
        Inventory inv = title == null
                ? Bukkit.createInventory(null, clamped * 9)
                : Bukkit.createInventory(null, clamped * 9, LEGACY.deserialize(title));
        if (title != null) engine.guiTitles.put(inv, title);
        return inv;
    }

    // ------------------------------------------------------------------
    // Inventory events (phase 17): clicks and closes. The click
    // listener fires for every inventory click, in script GUIs
    // and vanilla containers alike, mirroring Skript's event; the
    // context carries the view's top inventory, the clicked
    // slot's item (no value for an empty slot), and both slot
    // indices (within the clicked inventory, and raw within the
    // whole view). Cancellation writes through to the Bukkit
    // event, so a cancelled click moves nothing. Click and close
    // contexts also carry the top inventory's registered GUI id
    // (feedback B3), read from the engine's registry — never
    // from the inventory's title, which anyone can copy.
    // ------------------------------------------------------------------

    @EventHandler
    public void onInventoryClick(InventoryClickEvent event) {
        if (!(event.getWhoClicked() instanceof Player player)) return;
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventInventory = event.getInventory();
        ctx.guiEventId = engine.guiIdOf(event.getInventory());
        ctx.eventItem = normalizeItem(event.getCurrentItem());
        ctx.cursorItem = normalizeItem(event.getCursor());
        ctx.clickType = clickTypeName(event.getClick());
        ctx.clickedSlot = (double) event.getSlot();
        ctx.clickedRawSlot = (double) event.getRawSlot();
        ctx.cancellable = event;
        engine.fireEvent("inventoryClick", ctx, false);
    }

    @EventHandler
    public void onInventoryClose(InventoryCloseEvent event) {
        if (!(event.getPlayer() instanceof Player player)) return;
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventInventory = event.getInventory();
        ctx.guiEventId = engine.guiIdOf(event.getInventory());
        engine.fireEvent("inventoryClose", ctx, false);
    }

    /** The original's print form of a Bukkit click type (probed against the real Skript 2.17.1). */
    private static String clickTypeName(ClickType clickType) {
        return switch (clickType) {
            case LEFT -> "left mouse button";
            case RIGHT -> "right mouse button";
            case SHIFT_LEFT -> "left mouse button with shift";
            case SHIFT_RIGHT -> "right mouse button with shift";
            case MIDDLE -> "middle mouse button";
            case DROP -> "drop key";
            case NUMBER_KEY -> "number key";
            // Unprobed forms (DOUBLE_CLICK, CONTROL_DROP, CREATIVE,
            // SWAP_OFFHAND, WINDOW_BORDER_*, UNKNOWN): the enum name
            // in words, as a best-effort fallback.
            default -> clickType.name().toLowerCase(java.util.Locale.ROOT).replace('_', ' ');
        };
    }

    // ------------------------------------------------------------------
    // Inventory drags (phase 28): the event-item is the POST-drag
    // cursor and stays an item value even when empty (an air stack
    // of amount 0 — the original prints "0 airs"), unlike clicks,
    // where an empty event-item is no value. The affected slots are
    // the new-items map's keys, so slots the drag skips (an
    // incompatible item already sitting there) never appear.
    // Cancelling the drag stops the distribution; cancelling
    // clicks does NOT stop drags (probed live), so a GUI guard
    // has to cancel both events.
    // ------------------------------------------------------------------

    @EventHandler
    public void onInventoryDrag(InventoryDragEvent event) {
        if (!(event.getWhoClicked() instanceof Player player)) return;
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventInventory = event.getInventory();
        ItemStack cursor = event.getCursor();
        ctx.eventItem = cursor == null ? new ItemStack(Material.AIR, 0) : cursor.clone();
        ctx.cursorItem = normalizeItem(event.getOldCursor());
        List<Object> draggedSlots = new ArrayList<>();
        int topSize = event.getView().getTopInventory().getSize();
        for (int rawSlot : event.getNewItems().keySet()) {
            Inventory inv = rawSlot < topSize
                    ? event.getView().getTopInventory()
                    : event.getView().getBottomInventory();
            draggedSlots.add(new Engine.SlotRef(inv, event.getView().convertSlot(rawSlot)));
        }
        ctx.draggedSlots = draggedSlots;
        ctx.cancellable = event;
        engine.fireEvent("inventoryDrag", ctx, false);
    }
}
