import type { Emitters } from "../../emit-core.js";
import { andList, emitValue, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    itemWithName: (e) => `${emitValue(e.base)} named ${emitValue(e.name)}`,
    itemWithLore: (e) =>
      `${emitValue(e.base)} with lore ${andList(e.lines.map((l) => emitValue(l)))}`,
    itemWithAmount: (e) => `${emitValue(e.amount)} of ${emitValue(e.base)}`,
    itemWithModel: "engine-only",
    nameOf: (e) => {
      // Parenthesize an arithmetic operand, as with typeOf.
      return e.target.kind === "arith"
        ? `name of (${emitValue(e.target)})`
        : `name of ${emitValue(e.target)}`;
    },
    uuidOf: (e) =>
      e.target.kind === "arith"
        ? `uuid of (${emitValue(e.target)})`
        : `uuid of ${emitValue(e.target)}`,
    loreOf: (e) =>
      e.target.kind === "arith"
        ? `lore of (${emitValue(e.target)})`
        : `lore of ${emitValue(e.target)}`,
    amountOf: (e) =>
      e.target.kind === "arith"
        ? `amount of (${emitValue(e.target)})`
        : `amount of ${emitValue(e.target)}`,
    toolOf: (e) =>
      e.target.kind === "arith"
        ? `tool of (${emitValue(e.target)})`
        : `tool of ${emitValue(e.target)}`,
    offHandToolOf: (e) =>
      e.target.kind === "arith"
        ? `offhand tool of (${emitValue(e.target)})`
        : `offhand tool of ${emitValue(e.target)}`,
  },
  stmt: {
    give: (s, prefix, path) => [
      own(`${prefix}give ${String(s.amount)} ${s.itemName} to ${emitValue(s.target)}`, path, s.loc),
    ],
    giveItem: (s, prefix, path) => [
      own(`${prefix}give ${emitValue(s.item)} to ${emitValue(s.target)}`, path, s.loc),
    ],
    setItemName: (s, prefix, path) => [
      own(`${prefix}set name of ${emitValue(s.target)} to ${emitValue(s.name)}`, path, s.loc),
    ],
    setItemLore: (s, prefix, path) => [
      own(
        `${prefix}set lore of ${emitValue(s.target)} to ${andList(s.lines.map((l) => emitValue(l)))}`,
        path,
        s.loc,
      ),
    ],
    setItemAmount: (s, prefix, path) => [
      own(`${prefix}set amount of ${emitValue(s.target)} to ${emitValue(s.amount)}`, path, s.loc),
    ],
    setItemModel: "engine-only",
  },
};
