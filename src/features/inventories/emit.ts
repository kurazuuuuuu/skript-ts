import type { Expr, SourceLoc } from "../../ast.js";
import type { Emitters } from "../../emit-core.js";
import { emitValue, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

/**
 * The slot / inventory add-remove statements take item operands
 * only: the original rejects a bare number at load ("'3' can't
 * be added to a slot because the former is neither an item type
 * nor an item stack", probed), so the emitter rejects it at
 * build time with the same reason.
 */
function requireItemOperand(
  kind: "addToSlot" | "removeFromSlot" | "addToInventory" | "removeFromInventory",
  item: Expr,
  loc?: SourceLoc,
): void {
  if (item.kind !== "number") return;
  const phrase =
    kind === "addToSlot"
      ? "added to a slot"
      : kind === "removeFromSlot"
        ? "removed from a slot"
        : kind === "addToInventory"
          ? "added to an inventory"
          : "removed from an inventory";
  const location = loc ? ` (at ${loc.file}:${loc.line}:${loc.column})` : "";
  throw new Error(
    `a bare number can't be ${phrase} because it is neither an item type nor an item stack; wrap the count with withAmount(item(...), n)${location}`,
  );
}

export const emitters: Emitters<Nodes> = {
  expr: {
    itemCountIn: (e) => `amount of ${emitValue(e.item)} in ${emitValue(e.target)}`,
    freeSpaceFor: "engine-only",
    chestInventory: (e) =>
      `chest inventory with ${emitValue(e.rows)} rows${e.title !== undefined ? ` named ${emitValue(e.title)}` : ""}`,
    currentInventory: (e) => `${emitValue(e.target)}'s current inventory`,
    eventInventory: () => "event-inventory",
    slotItem: (e) => `slot ${emitValue(e.slot)} of ${emitValue(e.inventory)}`,
    clickedSlotIndex: () => "index of event-slot",
    clickedRawSlotIndex: () => "raw index of event-slot",
    guiEventId: "engine-only",
    draggedSlots: () => "event-slots",
    slotIndexOf: (e) =>
      e.target.kind === "arith"
        ? `index of (${emitValue(e.target)})`
        : `index of ${emitValue(e.target)}`,
    clickedClickType: () => "click type",
    eventCursor: "engine-only",
  },
  cond: {
    hasItem: (c, negated) => {
      // Both negations parse on the real Skript 2.17.1
      // (probed); "does not have" matches the house style of
      // the permission form above.
      return negated
        ? `${emitValue(c.target)} does not have ${emitValue(c.item)}`
        : `${emitValue(c.target)} has ${emitValue(c.item)}`;
    },
    canHoldItem: (c, negated) => {
      // Negated form probed on the real Skript 2.17.1:
      // "can't hold" (and "cannot hold") parse; "can not
      // hold" does not.
      return negated
        ? `${emitValue(c.target)} can't hold ${emitValue(c.item)}`
        : `${emitValue(c.target)} can hold ${emitValue(c.item)}`;
    },
    guiEventIs: "engine-only",
  },
  stmt: {
    setSlot: (s, prefix, path) => [
      own(
        `${prefix}set slot ${emitValue(s.slot)} of ${emitValue(s.inventory)} to ${emitValue(s.item)}`,
        path,
        s.loc,
      ),
    ],
    openInventory: (s, prefix, path) => [
      own(`${prefix}open ${emitValue(s.inventory)} to ${emitValue(s.target)}`, path, s.loc),
    ],
    openGui: (s, prefix, path) => [
      own(
        `${prefix}open chest inventory with ${emitValue(s.rows)} rows${s.title !== undefined ? ` named ${emitValue(s.title)}` : ""} to ${emitValue(s.target)}`,
        path,
        s.loc,
      ),
    ],
    openGuiTagged: "engine-only",
    closeInventory: (s, prefix, path) => [
      own(`${prefix}close ${emitValue(s.target)}'s inventory`, path, s.loc),
    ],
    removeItem: (s, prefix, path) => [
      own(`${prefix}remove ${emitValue(s.item)} from ${emitValue(s.target)}`, path, s.loc),
    ],
    removeAllItems: (s, prefix, path) => [
      own(`${prefix}remove all ${emitValue(s.item)} from ${emitValue(s.target)}`, path, s.loc),
    ],
    addToSlot: (s, prefix, path) => {
      requireItemOperand("addToSlot", s.item, s.loc);
      return [
        own(
          `${prefix}add ${emitValue(s.item)} to slot ${emitValue(s.slot)} of ${emitValue(s.inventory)}`,
          path,
          s.loc,
        ),
      ];
    },
    removeFromSlot: (s, prefix, path) => {
      requireItemOperand("removeFromSlot", s.item, s.loc);
      return [
        own(
          `${prefix}remove ${emitValue(s.item)} from slot ${emitValue(s.slot)} of ${emitValue(s.inventory)}`,
          path,
          s.loc,
        ),
      ];
    },
    addToInventory: (s, prefix, path) => {
      requireItemOperand("addToInventory", s.item, s.loc);
      return [own(`${prefix}add ${emitValue(s.item)} to ${emitValue(s.inventory)}`, path, s.loc)];
    },
    removeFromInventory: (s, prefix, path) => {
      requireItemOperand("removeFromInventory", s.item, s.loc);
      return [
        own(`${prefix}remove ${emitValue(s.item)} from ${emitValue(s.inventory)}`, path, s.loc),
      ];
    },
    setCursorItem: "engine-only",
  },
  event: {
    inventoryClick: () => "on inventory click",
    inventoryClose: () => "on inventory close",
    inventoryDrag: () => "on inventory drag",
  },
};
