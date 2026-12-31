import type { Expr, SourceLoc } from "../../ast.js";
import type { Emitters } from "../../emit-core.js";
import { andList, emitValue, invalidNameError, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

// The original's enchantment names (phase 28): the vanilla
// registry in space form, as used by the item-literal suffix
// (`diamond sword of fire aspect 2`), the enchant effect and
// the level-of expression. Underscore forms are rejected by
// the original (probed).
const EMIT_ENCHANTMENT_NAMES: ReadonlySet<string> = new Set([
  "aqua affinity",
  "bane of arthropods",
  "blast protection",
  "breach",
  "channeling",
  "binding curse",
  "vanishing curse",
  "density",
  "depth strider",
  "efficiency",
  "feather falling",
  "fire aspect",
  "fire protection",
  "flame",
  "fortune",
  "frost walker",
  "impaling",
  "infinity",
  "knockback",
  "looting",
  "loyalty",
  "luck of the sea",
  "lure",
  "mending",
  "multishot",
  "piercing",
  "power",
  "projectile protection",
  "protection",
  "punch",
  "quick charge",
  "respiration",
  "riptide",
  "sharpness",
  "silk touch",
  "smite",
  "soul speed",
  "sweeping edge",
  "swift sneak",
  "thorns",
  "unbreaking",
  "wind burst",
]);

function requireEnchantmentName(value: string, loc?: SourceLoc): void {
  if (!EMIT_ENCHANTMENT_NAMES.has(value)) {
    throw invalidNameError("enchantment name", value, loc);
  }
}

/**
 * Lower an itemWithEnchantment chain to the original's
 * item-literal suffix form: `diamond sword of sharpness 5 and
 * unbreaking 3`. The suffix exists only inside item type
 * literals in the original — applying it to a variable-held
 * item is a load error there (probed) — so the chain's base
 * must be an item literal chain; anything else is a build
 * error pointing at enchantItem instead.
 */
function emitEnchantedItem(e: Extract<Expr, { kind: "itemWithEnchantment" }>): string {
  const pairs: Array<[string, number]> = [];
  let cur: Expr = e;
  while (cur.kind === "itemWithEnchantment") {
    pairs.push([cur.enchant, cur.level]);
    cur = cur.base;
  }
  // The remaining base must be an item literal chain (item,
  // counted, named, lored, in any nesting). The wrappers are
  // re-assembled around the enchantment suffix in the original's
  // canonical order — count prefix, item, enchantments, name,
  // lore — because the suffix order matters there (probed:
  // "diamond sword of sharpness 7 named ""Keepsake""" reads back
  // fully, while "diamond sword named ""Keepsake"" of sharpness
  // 7" parses but silently evaluates to no value).
  let amount: Expr | null = null;
  let name: Expr | null = null;
  let lore: readonly Expr[] | null = null;
  let node: Expr = cur;
  while (node.kind !== "item") {
    if (node.kind === "itemWithAmount" && amount === null) {
      amount = node.amount;
      node = node.base;
    } else if (node.kind === "itemWithName" && name === null) {
      name = node.name;
      node = node.base;
    } else if (node.kind === "itemWithLore" && lore === null) {
      lore = node.lines;
      node = node.base;
    } else {
      throw new Error(
        "withEnchantment requires an item literal base (the original's enchantment suffix exists only in item type literals); apply enchantItem to a variable instead",
      );
    }
  }
  for (const [enchantName] of pairs) requireEnchantmentName(enchantName);
  pairs.reverse();
  let out = `${emitValue(node)} of ${pairs.map(([enchantName, level]) => `${enchantName} ${level}`).join(" and ")}`;
  if (name !== null) out = `${out} named ${emitValue(name)}`;
  if (lore !== null) out = `${out} with lore ${andList(lore.map((l) => emitValue(l)))}`;
  if (amount !== null) out = `${emitValue(amount)} of ${out}`;
  return out;
}

export const emitters: Emitters<Nodes> = {
  expr: {
    itemWithEnchantment: (e) => emitEnchantedItem(e),
    enchantmentLevelOf: (e) => {
      requireEnchantmentName(e.enchant, undefined);
      return e.target.kind === "arith"
        ? `${e.enchant} level of (${emitValue(e.target)})`
        : `${e.enchant} level of ${emitValue(e.target)}`;
    },
    enchantmentsOf: (e) =>
      e.target.kind === "arith"
        ? `enchantments of (${emitValue(e.target)})`
        : `enchantments of ${emitValue(e.target)}`,
  },
  stmt: {
    enchantItem: (s, prefix, path) => {
      requireEnchantmentName(s.enchant, s.loc);
      return [
        own(`${prefix}enchant ${emitValue(s.target)} with ${s.enchant} ${s.level}`, path, s.loc),
      ];
    },
    enchantSlot: (s, prefix, path) => {
      requireEnchantmentName(s.enchant, s.loc);
      return [
        own(
          `${prefix}enchant slot ${emitValue(s.slot)} of ${emitValue(s.inventory)} with ${s.enchant} ${s.level}`,
          path,
          s.loc,
        ),
      ];
    },
  },
};
