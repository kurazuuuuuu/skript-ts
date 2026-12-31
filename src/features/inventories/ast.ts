import type { Expr, SourceLoc } from "../../ast.js";

export type InventoriesEvent = "inventoryClick" | "inventoryClose" | "inventoryDrag";

export type InventoriesExpr =
  // Inventory operations (feedback lane D, 2026-11-13), semantics
  // probed against the real Skript 2.17.1 (probe rounds recorded
  // in the lane's probe notes):
  // - itemCountIn counts the stacks in a target inventory whose
  //   type equals the item pattern's type AND whose meta matches
  //   the pattern directionally (metaCompatible: fields the
  //   pattern specifies must match exactly, unspecified fields
  //   are free). A player target reads the player's whole
  //   inventory INCLUDING armor and the offhand; an inventory
  //   value target reads that inventory. The pattern's own amount
  //   is ignored (the count is of matching stacks' amounts).
  //   Skript form: `amount of <item> in <target>`.
  // - freeSpaceFor is ENGINE-ONLY: the original has no expression
  //   for it (every free-space / empty-slot amount form failed to
  //   parse). It returns how many more of the pattern fit into
  //   the target's STORAGE slots: an empty slot contributes the
  //   pattern material's max stack size, a slot holding a stack
  //   exactly similar to the pattern (Bukkit isSimilar — meta
  //   must match BOTH ways, unlike the directional counting
  //   match) contributes the room left in that stack, anything
  //   else contributes 0. Armor and the offhand never count.
  | { kind: "itemCountIn"; target: Expr; item: Expr }
  | { kind: "freeSpaceFor"; target: Expr; item: Expr }
  | { kind: "chestInventory"; rows: Expr; title?: Expr }
  | { kind: "currentInventory"; target: Expr }
  | { kind: "eventInventory" }
  | { kind: "slotItem"; inventory: Expr; slot: Expr }
  | { kind: "clickedSlotIndex" }
  | { kind: "clickedRawSlotIndex" }
  // GUI identity (feedback B3 / T4): the registered id of the
  // current inventory event's GUI, as text — no value when the
  // event's inventory is not a script GUI opened with a
  // GuiHandle (see openGuiTagged). ENGINE-ONLY: a title can be
  // spoofed by any renamed container, so identity has no .sk
  // form; the engine reads it from its own registry.
  | { kind: "guiEventId" }
  // Phase 28: drag slots and enchantment expressions.
  //
  // Drag events expose the affected slots as slot values
  // (`event-slots`). `index of` a slot counts within the
  // inventory the slot belongs to (the player's bottom inventory
  // uses player-inventory numbering). The original exposes no
  // raw view index and no owning inventory for drag slots, and
  // the `event-slots` list order is unspecified.
  //
  // Enchantment expressions mirror the original item-literal
  // suffix: the with-enchantment form exists only in item type
  // literals, and levels are literal integers there and in the
  // enchant effect.
  | { kind: "draggedSlots" }
  | { kind: "slotIndexOf"; target: Expr }
  | { kind: "clickedClickType" }
  | { kind: "eventCursor" };

export type InventoriesCond =
  // Inventory operations (feedback lane D, 2026-11-13), probed
  // against the real Skript 2.17.1:
  // - hasItem: the target inventory holds at least the pattern
  //   item's amount (its stack size; a bare item means 1) of
  //   stacks matching the pattern under the directional
  //   metaCompatible rule — see itemCountIn. Player targets
  //   include armor and the offhand. Native negated .sk form:
  //   `<target> does not have <item>` (probed; `doesn't have`
  //   parses too). Skript form: `<target> has <item>`.
  // - canHoldItem: at least the pattern's amount fits into the
  //   target's storage slots under the exact-similarity capacity
  //   rule — see freeSpaceFor. Identical in truth value to the
  //   original's `has space for` spelling in every probed state;
  //   the emitter uses `can hold`. Native negated form:
  //   `<target> can't hold <item>` (probed; `cannot hold`
  //   parses too, `can not hold` does not). Both are leaf
  //   conditions usable in while heads.
  | { kind: "hasItem"; target: Expr; item: Expr }
  | { kind: "canHoldItem"; target: Expr; item: Expr }
  // GUI identity condition (feedback B3 / T4), ENGINE-ONLY: the
  // current inventory event's inventory is a script GUI the
  // engine registered under this handle id (see openGuiTagged).
  // The match is by registered id, never by title text.
  | { kind: "guiEventIs"; guiId: string };

export type InventoriesStmt =
  | { kind: "setSlot"; inventory: Expr; slot: Expr; item: Expr; loc?: SourceLoc }
  | { kind: "openInventory"; target: Expr; inventory: Expr; loc?: SourceLoc }
  | { kind: "openGui"; target: Expr; rows: Expr; title?: Expr; loc?: SourceLoc }
  // GUI identity (feedback B3 / T4), ENGINE-ONLY: openGui with a
  // GuiHandle. A DISTINCT kind from openGui on purpose: engine-only
  // detection is kind-based, and tagging must not make the plain
  // core openGui engine-only. The engine registers the fresh
  // inventory under guiId; guiEventIs / guiEventId read it back.
  | {
      kind: "openGuiTagged";
      target: Expr;
      rows: Expr;
      title?: Expr;
      guiId: string;
      loc?: SourceLoc;
    }
  | { kind: "closeInventory"; target: Expr; loc?: SourceLoc }
  // Inventory operations (feedback lane D, 2026-11-13), probed
  // against the real Skript 2.17.1:
  // - removeItem removes up to the pattern item's amount (a bare
  //   item means 1) of matching stacks from the target, walking
  //   the inventory in slot order — main storage first, then
  //   armor, then the offhand for a player. A shortfall is NOT an
  //   error: what exists is removed and the rest is silently
  //   skipped (have 5, remove 10 -> 0 left). Matching is the
  //   directional metaCompatible rule, so a bare pattern strips
  //   named stacks too. Skript form: `remove <item> from
  //   <target>`.
  // - removeAllItems removes every matching stack regardless of
  //   the pattern's amount: `remove all <item> from <target>`.
  //   The builder rejects an amount-carrying pattern (the
  //   original has no `remove all <n> of` form).
  | { kind: "removeItem"; target: Expr; item: Expr; loc?: SourceLoc }
  | { kind: "removeAllItems"; target: Expr; item: Expr; loc?: SourceLoc }
  // Phase 28: GUI slice 2 — slot/inventory add/remove, cursor and enchantment effects.
  | { kind: "addToSlot"; inventory: Expr; slot: Expr; item: Expr; loc?: SourceLoc }
  | { kind: "removeFromSlot"; inventory: Expr; slot: Expr; item: Expr; loc?: SourceLoc }
  | { kind: "addToInventory"; inventory: Expr; item: Expr; loc?: SourceLoc }
  | { kind: "removeFromInventory"; inventory: Expr; item: Expr; loc?: SourceLoc }
  | { kind: "setCursorItem"; target: Expr; item: Expr; loc?: SourceLoc };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: InventoriesEvent;
  expr: InventoriesExpr;
  cond: InventoriesCond;
  stmt: InventoriesStmt;
  top: never;
}
