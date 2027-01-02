import type {
  EntityExprInput,
  Expr,
  ItemExpr,
  ItemExprInput,
  NumArg,
  NumExpr,
  PlayerExprInput,
  ScalarVarExpr,
  Stmt,
  TextExpr,
} from "../../ast.js";
import { toNumExpr, withLoc } from "../../builder.js";
import type { ItemName } from "../../item-names.js";

/** Construct a give statement. `itemName` takes the same completions (and plain-string escape) as item(). */
export function give(
  target: PlayerExprInput,
  itemName: ItemName | (string & {}),
  amount: number,
): Stmt {
  return withLoc({ kind: "give", target, itemName, amount });
}

// ---------------------------------------------------------------------------
// Core language (phase 17): items, inventories and GUIs
//
// Semantics mirror the real Skript 2.17.1, verified against the
// sandbox server with hand-written probes and a mineflayer bot
// (see the development log):
//
// - Item suffixes compose over any item-valued expression:
//   withName / withLore / withAmount materialize a real stack
//   (a bare item name becomes a fresh stack; a stack is cloned).
//   `type of` ignores meta. Equality of two stacks is type +
//   amount plus the meta fields BOTH stacks carry: names compare
//   case-sensitively, lore compares line by line, and a field
//   present on only one side is ignored (a named stack equals a
//   plain one). A stack prints as its type name (pluralized when
//   its amount is above 1) plus " named <name>"; lore never
//   prints.
// - nameOf yields an item's custom name (no value when unnamed),
//   an inventory's title, or a player's name. loreOf yields the
//   lore lines as a list (no value when there is no lore).
//   amountOf yields a stack's size (or a list's size, like
//   Skript's generic amount expression).
// - setItemName / setItemLore / setItemAmount rewrite the item
//   a scalar variable holds; a variable holding a bare type name
//   is materialized first, and a variable with no item value is
//   left untouched.
// - toolOf / offHandToolOf read the item in a player's main /
//   off hand (Skript's player-tool expressions). They are not
//   event values: they read the live hand wherever a player
//   value exists, so inside a block break the main hand yields
//   the digging tool while eventItem() yields the broken block
//   in item form. An empty hand reads as the air item — unlike
//   eventItem(), whose empty hand has no value.
// - chestInventory builds a fresh virtual chest inventory (rows
//   are clamped to 1..6 by the runtimes) that can be filled via
//   setSlot before or after openInventory shows it.
//   currentInventoryOf reads the inventory a player is viewing
//   — their own crafting inventory when nothing is open.
//   slotItem / setSlot address 0-based slots; a player used as
//   the inventory means their own inventory, and setting a slot
//   to a valueless item expression clears it.
// - onInventoryClick fires for every inventory click (top and
//   bottom halves alike) with eventItem() as the clicked slot's
//   item (no value for an empty slot), eventInventory() as the
//   view's top inventory, and the two slot-index expressions;
//   cancelEvent() inside is the standard GUI guard.
//   onInventoryClose fires when a view closes, by script or by
//   the player. Neither event carries a clicked-block or filter.
// ---------------------------------------------------------------------------

/** Construct a named-item expression: the item with a custom display name (`<item> named <name>`). */
export function withName(base: ItemExprInput, name: Expr): ItemExpr {
  return { kind: "itemWithName", base, name } as ItemExpr;
}

/** Construct a lored-item expression: the item with lore lines (`<item> with lore <a> and <b>`). At least one line is required. */
export function withLore(base: ItemExprInput, ...lines: Expr[]): ItemExpr {
  if (lines.length === 0) throw new RangeError("withLore requires at least one lore line");
  return { kind: "itemWithLore", base, lines } as unknown as ItemExpr;
}

/** Construct a counted-item expression: a stack of the item (`<count> of <item>`). */
export function withAmount(base: ItemExprInput, amount: NumArg): ItemExpr {
  return { kind: "itemWithAmount", base, amount: toNumExpr(amount) } as ItemExpr;
}

/**
 * Construct an item expression with another model: the item with its
 * `item_model` component set to this id, such as `"demo:relic"` (`minecraft:`
 * when it has no namespace). The model can come from any resource pack.
 * An empty text or no value removes the component; a text that is no valid id
 * leaves the item as it is, with a warning in the log. Engine-only.
 */
export function withItemModel(base: ItemExprInput, model: Expr): ItemExpr {
  return { kind: "itemWithModel", base, model } as ItemExpr;
}

/** Construct a name-of expression: an item's custom name, an inventory's title, a player's or a world's name, or an entity's custom name. For an entity without one, the engine gives the name of its type (`Cow`), but Skript a value that only reads well when sent alone; use typeOf to tell kinds apart. */
export function nameOf(target: Expr): TextExpr {
  return { kind: "nameOf", target } as TextExpr;
}

/** Construct a uuid-of expression: the UUID of a player, another entity or a world as text (feedback B6-3), `uuid of %target%` under Skript. Anything else has no value. */
export function uuidOf(target: Expr): TextExpr {
  return { kind: "uuidOf", target } as TextExpr;
}

/** Construct a lore-of expression: an item's lore lines as a list (no value when the item has no lore). */
export function loreOf(target: Expr): Expr {
  return { kind: "loreOf", target };
}

/** Construct an amount-of expression: a stack's size (or a list's size; 1 for a block). */
export function amountOf(target: Expr): NumExpr {
  return { kind: "amountOf", target } as NumExpr;
}

/** Construct a tool-of expression: the item in the main hand of a player or another living entity (`tool of %entity%`). An empty hand reads as an air item, exactly like Skript's tool expression; only a target that is not a living entity has no value. In a block break this is the digging tool — eventItem() there is the broken block in item form, not the tool. */
export function toolOf(target: EntityExprInput): ItemExpr {
  return { kind: "toolOf", target } as ItemExpr;
}

/** Construct an off-hand tool-of expression: the item in the off hand of a player or another living entity (`offhand tool of %entity%`). The same value rules as toolOf: an empty off hand reads as an air item, and only a target that is not a living entity has no value. This is the typed read that replaces scanning slot 40 of the inventory by hand. */
export function offHandToolOf(target: EntityExprInput): ItemExpr {
  return { kind: "offHandToolOf", target } as ItemExpr;
}

/** Construct a give-item statement: hand an item-valued expression (meta included) to a player. */
export function giveItem(target: PlayerExprInput, itemValue: ItemExprInput): Stmt {
  return withLoc({ kind: "giveItem", target, item: itemValue });
}

/** Construct a set-item-name statement: rewrite the display name of the item a scalar variable holds. */
export function setItemName(target: ScalarVarExpr, name: Expr): Stmt {
  return withLoc({ kind: "setItemName", target, name });
}

/** Construct a set-item-lore statement: replace the lore of the item a scalar variable holds. At least one line is required. */
export function setItemLore(target: ScalarVarExpr, ...lines: Expr[]): Stmt {
  if (lines.length === 0) throw new RangeError("setItemLore requires at least one lore line");
  return withLoc({ kind: "setItemLore", target, lines });
}

/** Construct a set-item-amount statement: resize the stack a scalar variable holds. */
export function setItemAmount(target: ScalarVarExpr, amount: NumArg): Stmt {
  return withLoc({ kind: "setItemAmount", target, amount: toNumExpr(amount) });
}

/** Construct a set-item-model statement: change the `item_model` component of the item a scalar variable holds, with the same ids as withItemModel. An empty text or no value removes it. Engine-only. */
export function setItemModel(target: ScalarVarExpr, model: Expr): Stmt {
  return withLoc({ kind: "setItemModel", target, model });
}
