import type { Expr, ScalarVarExpr, SourceLoc } from "../../ast.js";

export type ItemsExpr =
  // Core-language items, inventories and GUIs (phase 17). All
  // semantics were probed against the real Skript 2.17.1 in the
  // sandbox (see the development log for the probe rounds):
  //
  // - Item construction composes suffixes over any item-valued
  //   expression: `<base> named <text>`, `<base> with lore <a> and
  //   <b>`, `<count> of <base>`. The wrappers materialize a real
  //   item stack: a bare item name becomes a fresh stack, a stack
  //   is cloned and re-meta'd. `type of` a meta'd stack is still
  //   its material. Stack-vs-stack equality (phase 11 rules) is
  //   type + amount, PLUS meta fields — but a field only counts
  //   when BOTH stacks carry it: a named stack equals a plain one,
  //   two differently named stacks differ, name comparison is
  //   case-SENSITIVE, and lore compares line by line. A stack
  //   prints as its type name (pluralized with its amount when
  //   above 1: "3 diamond swords") plus " named <name>" when it
  //   has a custom name; lore never prints.
  // - nameOf reads the custom name of an item (no value when the
  //   item is unnamed), the title of an inventory, or the name of
  //   a player. loreOf reads an item's lore lines as a list (no
  //   value when the item has no lore). amountOf reads a stack's
  //   size (and, like Skript's generic amount expression, a list's
  //   size).
  // - chestInventory is a fresh virtual chest inventory value
  //   (`chest inventory with <rows> rows [named <title>]`); it
  //   exists independently of any player until opened, and slots
  //   can be filled before or after opening. currentInventory is
  //   the inventory a player is currently viewing (their chest
  //   GUI while one is open; with nothing open it is their own
  //   crafting inventory, as in Skript). eventInventory is the
  //   top inventory of an inventory click / close event.
  // - slotItem reads the item in a slot of an inventory value (a
  //   player target means their own inventory); an empty slot has
  //   no value. Slot indices are 0-based within the inventory.
  // - clickedSlotIndex / clickedRawSlotIndex are the inventory
  //   click event's slot coordinates: the index within the
  //   inventory that was clicked (the player's own inventory
  //   counts from its top-left when the bottom half is clicked),
  //   and the raw index within the whole view (top inventory
  //   first) — Skript's `index of event-slot` and `raw index of
  //   event-slot`.
  // - toolOf / offHandToolOf read the item in a player's MAIN /
  //   OFF hand (`tool of %player%` / `offhand tool of %player%`,
  //   Skript's player-tool expressions). They are NOT event
  //   values — they read the live hand in any context that has a
  //   player (in a block break the main hand is the digging tool,
  //   where event-item is the broken block in item form instead).
  //   An empty hand reads as the AIR item here, NOT as no value
  //   (probed on the real Skript: an empty hand has a value
  //   whose type is "air") — the deliberate contrast with
  //   event-item, whose empty hand is absent. Only a non-player
  //   target has no value. The string form is the plain "air":
  //   Bukkit/Skript report the empty hand as an amount-0 stack
  //   ("0 airs"), and feedback G3 (2026-11-14, third batch) had
  //   that unified to "air" — the engine normalizes the hand
  //   read to an air item that reads as amount 1.
  | { kind: "itemWithName"; base: Expr; name: Expr }
  | { kind: "itemWithLore"; base: Expr; lines: readonly Expr[] }
  | { kind: "itemWithAmount"; base: Expr; amount: Expr }
  // Engine-only: the item with another `item_model` component.
  | { kind: "itemWithModel"; base: Expr; model: Expr }
  | { kind: "nameOf"; target: Expr }
  // Player UUID (feedback B6-3): the target player's UUID as a
  // text. Dual-mode: the engine reads OfflinePlayer.getUniqueId(),
  // and Skript mode emits its `uuid of %player%` form (probed
  // against the real Skript 2.17.1 in the sandbox). A non-player
  // target has no value in both runtimes.
  | { kind: "uuidOf"; target: Expr }
  | { kind: "loreOf"; target: Expr }
  | { kind: "amountOf"; target: Expr }
  | { kind: "toolOf"; target: Expr }
  | { kind: "offHandToolOf"; target: Expr };

export type ItemsStmt =
  | { kind: "give"; target: Expr; itemName: string; amount: number; loc?: SourceLoc }
  // Core-language inventory and GUI statements (phase 17),
  // mirroring the change / effect forms probed against the real
  // Skript 2.17.1:
  // - giveItem hands an item-valued expression (meta included) to
  //   a player: Skript's `give <item> to <player>`.
  // - setItemName / setItemLore / setItemAmount rewrite the item
  //   a scalar variable holds (`set name of {v} to ...` and
  //   friends). The variable's current value is materialized
  //   first (a bare type name becomes a stack), the meta is
  //   rewritten, and the stack is stored back; a variable with no
  //   item value is left untouched.
  // - setSlot writes an item into one slot of an inventory value
  //   (`set slot <n> of <inventory> to <item>`); a player target
  //   means their own inventory, and an item expression with no
  //   value clears the slot.
  // - openInventory shows an inventory value to a player;
  //   openGui is the direct form that builds a fresh chest
  //   inventory and opens it in one statement (`open chest
  //   inventory with <rows> rows [named <title>] to <player>`);
  //   closeInventory closes what a player is viewing (`close
  //   <player>'s inventory`).
  | { kind: "giveItem"; target: Expr; item: Expr; loc?: SourceLoc }
  | { kind: "setItemName"; target: ScalarVarExpr; name: Expr; loc?: SourceLoc }
  | { kind: "setItemLore"; target: ScalarVarExpr; lines: readonly Expr[]; loc?: SourceLoc }
  | { kind: "setItemAmount"; target: ScalarVarExpr; amount: Expr; loc?: SourceLoc }
  // Engine-only: the same for the `item_model` component.
  | { kind: "setItemModel"; target: ScalarVarExpr; model: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: ItemsExpr;
  cond: never;
  stmt: ItemsStmt;
  top: never;
}
