import type {
  Cond,
  EntityExprInput,
  Expr,
  InventoryExpr,
  ChangeableInventoryExprInput,
  InventoryExprInput,
  ItemExpr,
  ItemExprInput,
  MaybeItemExpr,
  MaybeTextExpr,
  NumArg,
  NumExpr,
  PlayerExpr,
  PlayerExprInput,
  Stmt,
  TextExpr,
  TopLevel,
} from "../../ast.js";
import type { EventBody, EventOptions } from "../../builder.js";
import { bodyOf, plainEvent, toNumExpr, withLoc } from "../../builder.js";
import { eventItem } from "../event-values/api.js";
import { player } from "../values/api.js";

/** The context of an onInventoryClick handler: the clicked item is absent for an empty slot, the cursor item for an empty cursor, the GUI id when the inventory is not a tagged script GUI. */
export interface InventoryClickCtx {
  player(): PlayerExpr;
  eventItem(): MaybeItemExpr;
  eventInventory(): InventoryExpr;
  clickedSlotIndex(): NumExpr;
  clickedRawSlotIndex(): NumExpr;
  clickedClickType(): TextExpr;
  eventCursor(): MaybeItemExpr;
  guiEventId(): MaybeTextExpr;
}

/** The context of an onInventoryClose handler. */
export interface InventoryCloseCtx {
  player(): PlayerExpr;
  eventInventory(): InventoryExpr;
}

/** The context of an onInventoryDrag handler: eventItem is the post-drag cursor, which always has a value (an air item of amount 0 when the drag empties it). */
export interface InventoryDragCtx {
  player(): PlayerExpr;
  eventInventory(): InventoryExpr;
  eventItem(): ItemExpr;
  draggedSlots(): Expr;
  eventCursor(): MaybeItemExpr;
}

const inventoryClickCtx: InventoryClickCtx = {
  player: () => player(),
  eventItem: () => eventItem() as Expr as MaybeItemExpr,
  eventInventory: () => eventInventory(),
  clickedSlotIndex: () => clickedSlotIndex(),
  clickedRawSlotIndex: () => clickedRawSlotIndex(),
  clickedClickType: () => clickedClickType(),
  eventCursor: () => eventCursor() as Expr as MaybeItemExpr,
  guiEventId: () => guiEventId() as Expr as MaybeTextExpr,
};

const inventoryCloseCtx: InventoryCloseCtx = {
  player: () => player(),
  eventInventory: () => eventInventory(),
};

const inventoryDragCtx: InventoryDragCtx = {
  player: () => player(),
  eventInventory: () => eventInventory(),
  eventItem: () => eventItem(),
  draggedSlots: () => draggedSlots(),
  eventCursor: () => eventCursor() as Expr as MaybeItemExpr,
};

/** Construct a chest-inventory expression: a fresh virtual chest inventory with the given rows (1..6) and optional title. */
export function chestInventory(rows: NumArg, title?: Expr): InventoryExpr {
  const rowsExpr = toNumExpr(rows);
  return title === undefined
    ? ({ kind: "chestInventory", rows: rowsExpr } as InventoryExpr)
    : ({ kind: "chestInventory", rows: rowsExpr, title } as InventoryExpr);
}

/** Construct a current-inventory expression: the inventory the player is currently viewing. */
export function currentInventoryOf(target: EntityExprInput): InventoryExpr {
  return { kind: "currentInventory", target } as InventoryExpr;
}

/** Construct an event-inventory expression: the top inventory of an inventory click / close event. */
export function eventInventory(): InventoryExpr {
  return { kind: "eventInventory" } as InventoryExpr;
}

/** Construct a slot-item expression: the item in a 0-based slot of an inventory (a player means their own inventory). */
export function slotItem(inventory: InventoryExprInput, slot: NumArg): ItemExpr {
  return { kind: "slotItem", inventory, slot: toNumExpr(slot) } as ItemExpr;
}

/** Construct a clicked-slot-index expression: the clicked slot's index within its own inventory (inventory click events). */
export function clickedSlotIndex(): NumExpr {
  return { kind: "clickedSlotIndex" } as NumExpr;
}

/** Construct a clicked-raw-slot-index expression: the clicked slot's index within the whole view (inventory click events). */
export function clickedRawSlotIndex(): NumExpr {
  return { kind: "clickedRawSlotIndex" } as NumExpr;
}

/** Construct a set-slot statement: write an item into a 0-based slot of an inventory (a player means their own inventory). */
export function setSlot(
  inventory: InventoryExprInput,
  slot: NumArg,
  itemValue: ItemExprInput,
): Stmt {
  return withLoc({ kind: "setSlot", inventory, slot: toNumExpr(slot), item: itemValue });
}

/** Construct an open-inventory statement: show an inventory value to a player. */
export function openInventory(target: PlayerExprInput, inventory: InventoryExprInput): Stmt {
  return withLoc({ kind: "openInventory", target, inventory });
}

// ---------------------------------------------------------------------------
// GUI identity (feedback B3, with the T4 typed-identifier angle):
// an unspoofable identity for script-opened GUIs.
//
// Title matching is NOT identity: inventoryTitle()/nameOf reads
// the real title of ANY inventory, so a player-renamed chest (or
// any container) titled "Shop Menu" is indistinguishable from
// the script's own shop GUI, and a click handler guarding on the
// title alone can be fooled. A GuiHandle is the typed fix: pass
// one to openGui and the engine registers the opened inventory
// under the handle's id in its own registry — a value no player
// action can forge, because it never comes from the inventory
// itself. Inside inventory events, guiEventIs(handle) tests the
// current event inventory's registered id and guiEventId()
// reads it as text.
//
// Matching is by handle/id, never by title text (T4). Handles
// are plain build-time values: define one once
// (const shopGui = guiHandle("shop")) and reuse the same handle
// at the open site and in every handler.
//
// All three constructs are ENGINE-ONLY: the identity lives in
// the engine's registry, so there is no .sk form. A tagged open
// is its own statement kind (openGuiTagged) precisely so that
// kind-based engine-only detection does not drag the plain,
// fully core openGui with it — untagged openGui scripts stay
// portable.
// ---------------------------------------------------------------------------

/**
 * A typed identifier for a script GUI (feedback B3 / T4). See
 * guiHandle(): the handle carries only its `id`; matching is by
 * that id, never by the GUI's title text.
 */
export interface GuiHandle {
  /** The GUI's registered id (a non-empty string). */
  readonly id: string;
}

function requireGuiId(id: unknown): string {
  if (typeof id !== "string" || id.trim() === "") {
    throw new RangeError("gui handle id must be a non-empty string");
  }
  return id;
}

/**
 * Construct a GUI handle (feedback B3 / T4): the typed identifier
 * of a script GUI. Pass it as openGui's fourth argument to
 * register the opened GUI under this id, and to guiEventIs() to
 * recognize the GUI again inside inventory events. The id must
 * be a non-empty string. ENGINE-ONLY feature.
 */
export function guiHandle(id: string): GuiHandle {
  return { id: requireGuiId(id) };
}

/**
 * Construct an open-GUI statement: build a fresh chest inventory
 * (rows 1..6, optional title) and open it to a player. With a
 * GuiHandle as the fourth argument the opened GUI is registered
 * under the handle's id (ENGINE-ONLY — see guiHandle); without
 * one the statement is plain core language.
 */
export function openGui(
  target: PlayerExprInput,
  rows: NumArg,
  title?: Expr,
  gui?: GuiHandle,
): Stmt {
  const rowsExpr = toNumExpr(rows);
  if (gui !== undefined) {
    const guiId = requireGuiId(gui?.id);
    return title === undefined
      ? withLoc({ kind: "openGuiTagged", target, rows: rowsExpr, guiId })
      : withLoc({ kind: "openGuiTagged", target, rows: rowsExpr, title, guiId });
  }
  return title === undefined
    ? withLoc({ kind: "openGui", target, rows: rowsExpr })
    : withLoc({ kind: "openGui", target, rows: rowsExpr, title });
}

/**
 * Construct a GUI-identity condition (feedback B3 / T4): true
 * when the current inventory event's inventory is a script GUI
 * registered under the handle's id. False outside inventory
 * events and for inventories the script did not tag — including
 * title lookalikes. ENGINE-ONLY.
 */
export function guiEventIs(gui: GuiHandle): Cond {
  return { kind: "guiEventIs", guiId: requireGuiId(gui?.id) };
}

/**
 * Construct a GUI-event-id expression (feedback B3 / T4): the
 * registered id (text) of the current inventory event's GUI, or
 * no value when the event's inventory is not a tagged script
 * GUI. ENGINE-ONLY.
 */
export function guiEventId(): TextExpr {
  return { kind: "guiEventId" } as TextExpr;
}

/** Construct a close-inventory statement: close the inventory view a player has open. */
export function closeInventory(target: PlayerExprInput): Stmt {
  return withLoc({ kind: "closeInventory", target });
}

/** Construct an inventory-click event: fires for every click in an inventory view, with eventItem / eventInventory / slot indices set. */
export function onInventoryClick(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onInventoryClick(
  body: (ctx: InventoryClickCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onInventoryClick(
  body: EventBody<InventoryClickCtx>,
  options?: EventOptions,
): TopLevel {
  return withLoc(
    plainEvent("inventoryClick", bodyOf(body, inventoryClickCtx), options, "onInventoryClick"),
  );
}

/** Construct an inventory-close event: fires when a player closes an inventory view. */
export function onInventoryClose(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onInventoryClose(
  body: (ctx: InventoryCloseCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onInventoryClose(
  body: EventBody<InventoryCloseCtx>,
  options?: EventOptions,
): TopLevel {
  return withLoc(
    plainEvent("inventoryClose", bodyOf(body, inventoryCloseCtx), options, "onInventoryClose"),
  );
}

// ---------------------------------------------------------------------------
// Inventory operations (feedback lane D, 2026-11-13): test, count,
// remove and capacity-check the items in a player's inventory (or
// an inventory value). All semantics were probed against the real
// Skript 2.17.1 before designing (five probe rounds; the records
// live with the lane's notes):
//
// - Matching (hasItem / itemCountIn / removeItem /
//   removeAllItems) is DIRECTIONAL, exactly like the original's
//   item conditions: a stack matches the pattern when its type
//   equals the pattern's type and every meta field the pattern
//   specifies (custom name, lore, ...) matches exactly —
//   unspecified fields are free. So a bare `diamond` pattern
//   matches named diamonds too, while a `diamond named "Gem"`
//   pattern matches only the stacks carrying that name. A
//   pattern is an item expression: use withAmount(...) to ask
//   for more than 1; a bare pattern means an amount of 1.
// - The target is a player (their whole inventory: main storage,
//   armor AND offhand all count for has / count / remove) or an
//   inventory value (a chestInventory, currentInventoryOf(...),
//   eventInventory(), ...). The .sk forms emitted are the
//   original's own: `<target> has <item>`,
//   `amount of <item> in <target>`, `remove <item> from
//   <target>`, `remove all <item> from <target>`.
// - removeItem is PARTIAL, like the original: asking for more
//   than the inventory holds removes what exists and silently
//   skips the rest — it never fails and never goes negative.
//   Stacks are consumed in slot order (main storage, then armor,
//   then the offhand).
// - Capacity (canHoldItem / freeSpaceFor) follows a DIFFERENT,
//   stricter rule — the original's own: only the 36 storage
//   slots count (armor and the offhand never do), an empty slot
//   fits a full max-size stack of the pattern's material, and a
//   partially filled slot only takes more of a stack EXACTLY
//   similar to the pattern (meta equal both ways — a plain
//   diamond stack gives a named pattern no merge room, and vice
//   versa). An empty inventory therefore holds 36 x 64 = 2304
//   diamonds but only 36 diamond swords.
// - freeSpaceFor has NO form in the original (every free-space /
//   empty-slot amount expression failed to parse), so it is an
//   ENGINE-ONLY expression: a script using it deploys IR-only,
//   like the other engine builtins. canHoldItem is the portable
//   boolean form of the same number.
// - A target or pattern with no value (an unset item variable, a
//   non-player target) reads as: has = false, count / free
//   space = no value, remove = a no-op (engine micro-choice,
//   mirroring how the other item operations treat missing
//   values).
// ---------------------------------------------------------------------------

/** Test whether a target inventory holds at least the pattern item's amount of matching items. */
export function hasItem(target: InventoryExprInput, item: ItemExprInput): Cond {
  return { kind: "hasItem", target, item };
}

/** Read how many items matching the pattern a target inventory holds (armor and offhand included for players); 0 when the target has no inventory. */
export function itemCountIn(target: InventoryExprInput, item: ItemExprInput): NumExpr {
  return { kind: "itemCountIn", target, item } as NumExpr;
}

/** Remove up to the pattern item's amount of matching items from a target, in slot order; a shortfall removes what exists. */
export function removeItem(target: ChangeableInventoryExprInput, item: ItemExprInput): Stmt {
  return withLoc({ kind: "removeItem", target, item });
}

/** Remove every item matching the pattern from a target, whatever the count. The pattern must not carry an amount. */
export function removeAllItems(target: ChangeableInventoryExprInput, item: ItemExprInput): Stmt {
  if (item.kind === "itemWithAmount") {
    throw new RangeError(
      "removeAllItems takes a bare item pattern: 'remove all' has no counted form in Skript — " +
        "use removeItem with withAmount(...) to remove a fixed number instead",
    );
  }
  return withLoc({ kind: "removeAllItems", target, item });
}

/** Test whether the pattern item's amount still fits into a target's storage slots (exact-similarity merging; see the section note). */
export function canHoldItem(target: InventoryExprInput, item: ItemExprInput): Cond {
  return { kind: "canHoldItem", target, item };
}

/** Read how many more of the pattern item fit into a target's storage slots. ENGINE-ONLY: Skript has no such expression. */
export function freeSpaceFor(target: InventoryExprInput, item: ItemExprInput): NumExpr {
  return { kind: "freeSpaceFor", target, item } as NumExpr;
}

/** Construct a dragged-slots expression: the slot values a drag distributes into (inventory drag events), for use with a list loop and slotIndexOf. */
export function draggedSlots(): Expr {
  return { kind: "draggedSlots" };
}

/** Construct a slot-index expression: a slot value's index within the inventory it belongs to. */
export function slotIndexOf(target: Expr): NumExpr {
  return { kind: "slotIndexOf", target } as NumExpr;
}

/** Construct a clicked-click-type expression: the click's type as text (inventory click events). */
export function clickedClickType(): TextExpr {
  return { kind: "clickedClickType" } as TextExpr;
}

/** Construct an event-cursor expression: the item on the event player's cursor (inventory click/drag events). Engine-only: the original has no cursor syntax. */
export function eventCursor(): ItemExpr {
  return { kind: "eventCursor" } as ItemExpr;
}

/** Construct an add-to-slot statement: add an item into a 0-based slot of an inventory, merging with a similar stack; whatever does not fit or match is silently dropped. */
export function addToSlot(
  inventory: InventoryExprInput,
  slot: NumArg,
  itemValue: ItemExprInput,
): Stmt {
  return withLoc({ kind: "addToSlot", inventory, slot: toNumExpr(slot), item: itemValue });
}

/** Construct a remove-from-slot statement: subtract an item from a 0-based slot of an inventory, matching by type only. */
export function removeFromSlot(
  inventory: InventoryExprInput,
  slot: NumArg,
  itemValue: ItemExprInput,
): Stmt {
  return withLoc({ kind: "removeFromSlot", inventory, slot: toNumExpr(slot), item: itemValue });
}

/** Construct an add-to-inventory statement: add an item to an inventory (merge similar partial stacks, then empty slots); the rest is silently dropped. */
export function addToInventory(
  inventory: ChangeableInventoryExprInput,
  itemValue: ItemExprInput,
): Stmt {
  return withLoc({ kind: "addToInventory", inventory, item: itemValue });
}

/** Construct a remove-from-inventory statement: subtract an item from an inventory by type, in slot order. */
export function removeFromInventory(
  inventory: ChangeableInventoryExprInput,
  itemValue: ItemExprInput,
): Stmt {
  return withLoc({ kind: "removeFromInventory", inventory, item: itemValue });
}

/** Construct a set-cursor-item statement: replace the item on a player's cursor. Engine-only: the original has no cursor syntax. */
export function setCursorItem(target: PlayerExprInput, itemValue: ItemExprInput): Stmt {
  return withLoc({ kind: "setCursorItem", target, item: itemValue });
}

/** Construct an inventory-drag event: fires for every drag in an inventory view, with eventItem (the post-drag cursor) / eventInventory / dragged slots set. */
export function onInventoryDrag(body: readonly Stmt[], options?: EventOptions): TopLevel;

export function onInventoryDrag(
  body: (ctx: InventoryDragCtx) => readonly Stmt[],
  options?: EventOptions,
): TopLevel;

export function onInventoryDrag(
  body: EventBody<InventoryDragCtx>,
  options?: EventOptions,
): TopLevel {
  return withLoc(
    plainEvent("inventoryDrag", bodyOf(body, inventoryDragCtx), options, "onInventoryDrag"),
  );
}
