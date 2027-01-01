import type {
  AnyListExpr,
  ContentsExpr,
  Expr,
  InventoryExpr,
  InventoryExprInput,
  ItemExpr,
  ItemExprInput,
  ItemListExpr,
  PlayerExprInput,
} from "../../ast.js";

/** Construct an ender-chest expression: the inventory of a player's ender chest, 27 slots, whether it is open or not. Use it like any other inventory. */
export function enderChestOf(player: PlayerExprInput): InventoryExpr {
  return { kind: "enderChestOf", target: player } as InventoryExpr;
}

/** Construct an items-in expression: the items of an inventory, slot by slot without the empty ones, for loopList(). A player's armor and off hand are in it. The loop goes from slot to slot, and loopValue() is what is in the slot now, also after a change to it. There is no loopIndex() for it. */
export function itemsIn(inventory: InventoryExprInput): ItemListExpr {
  return { kind: "itemsIn", inventory } as Expr as unknown as ItemListExpr;
}

/**
 * Construct a contents expression: the items inside an item, a bundle, a shulker box or another container that
 * was picked up with its contents. Empty for anything else. Loop over it with loopList(), or count in it with
 * itemCountIn() and hasItem(). To change it, make a new item with withContents(). ENGINE-ONLY.
 */
export function contentsOf(item: ItemExprInput): ContentsExpr {
  return { kind: "contentsOf", item } as Expr as unknown as ContentsExpr;
}

/**
 * Construct a with-contents expression: the item with these items inside, in place of what was there. The
 * contents are an array of items, a list variable, itemsIn() or contentsOf(); an empty array empties it.
 * An item that cannot hold any stays as it is. ENGINE-ONLY.
 */
export function withContents(
  item: ItemExprInput,
  contents: readonly ItemExprInput[] | AnyListExpr | ItemListExpr,
): ItemExpr {
  return (
    Array.isArray(contents)
      ? { kind: "withContents", base: item, items: [...contents] }
      : { kind: "withContents", base: item, list: contents as unknown as Expr }
  ) as ItemExpr;
}
