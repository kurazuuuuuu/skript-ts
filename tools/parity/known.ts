/**
 * The differences that are meant to be, each with the place in the
 * documents that tells users about it.
 */
import type { Difference, Known } from "./compare.js";

/** The text of a result, without its type and the exact number. */
const text = (result: string): string => result.split("|").slice(2).join("|");
const of = ({ probe }: Difference, ...kinds: string[]): boolean => kinds.includes(probe.kind);

/** The values that the engine holds as text and Skript does not. */
const NAMED = new Set(["dirt", "diamond sword", "air", "creative", "rain", "13:00"]);
const NAMES = new Set(['"dirt"', '"creative"', '""']);
const inputs = (d: Difference): string[] => Object.values(d.inputs);
const CONVERSIONS = "docs/reference/value-conversions.md";

/** Skript has no value, or the condition is false. */
const nothing = (result: string): boolean => result === "-" || text(result).includes("<none>");

const TEXT_EXPRESSIONS = [
  "arith",
  "charAt",
  "coloredText",
  "firstChars",
  "formattedText",
  "joinText",
  "lastChars",
  "lowerCase",
  "splitText",
  "substring",
  "textLength",
  "uncoloredText",
  "unformattedText",
  "upperCase",
];
const ITEM_EXPRESSIONS = [
  "amountOf",
  "canHoldItem",
  "customModelDataOf",
  "itemWithAmount",
  "itemWithLore",
];

export const KNOWN: readonly Known[] = [
  {
    doc: CONVERSIONS,
    says: "a game mode, a weather and a clock time are texts in the engine",
    matches: (d) =>
      (nothing(d.skript) &&
        of(d, ...TEXT_EXPRESSIONS) &&
        inputs(d).some((name) => NAMED.has(name))) ||
      (of(d, "equals", "notEquals", "greaterOrEqual", "lessOrEqual", "contains") &&
        inputs(d).some((name) => NAMED.has(name)) &&
        inputs(d).some((name) => NAMES.has(name))) ||
      (of(d, "contains") && d.inputs["container"] === "13:00") ||
      (of(d, "itemWithName") && NAMED.has(d.inputs["name"] ?? "")) ||
      (of(d, "item") && text(d.skript) === text(d.engine)),
  },
  {
    doc: CONVERSIONS,
    says: "works in the engine where an item is expected",
    matches: (d) =>
      nothing(d.skript) &&
      of(d, "itemWithName", ...ITEM_EXPRESSIONS) &&
      inputs(d).includes('"dirt"'),
  },
  {
    doc: CONVERSIONS,
    says: "An entity, a block or an item equals the text of its type",
    matches: (d) =>
      of(d, "equals", "notEquals", "greaterOrEqual", "lessOrEqual", "contains") &&
      inputs(d).includes("5 dirt") &&
      inputs(d).includes('"dirt"'),
  },
  {
    doc: "docs/reference/text.md",
    says: "for some values Skript's `contains` changes its answer there",
    sometimes: true,
    matches: (d) =>
      of(d, "contains") &&
      ["chest block", "player", "villager", "chest inventory", "player's inventory"].includes(
        d.inputs["container"] ?? "",
      ),
  },
  {
    doc: CONVERSIONS,
    says: "prints `0 dirts` in Skript and `0 airs` in the engine",
    matches: (d) => of(d, "itemWithAmount") && /^0 .*s( named .*)?$/.test(text(d.skript)),
  },
  {
    doc: CONVERSIONS,
    says: "With an empty hand kept in a variable it is true in Skript",
    matches: (d) => of(d, "hasItem") && d.inputs["item"] === "empty hand",
  },
  {
    doc: CONVERSIONS,
    says: "For an air block Skript says `0` or `1`",
    sometimes: true,
    matches: (d) => of(d, "amountOf") && inputs(d).includes("air block"),
  },
  {
    doc: CONVERSIONS,
    says: "inside `fmt()` it prints `<lang:entity.minecraft.cow>`",
    // Compared as words: <lang:entity.minecraft.armor_stand> and "Armor Stand".
    matches: (d) =>
      of(d, "nameOf") &&
      text(d.skript)
        .replace(/<lang:(?:entity|block|item)\.minecraft\.(\w+)>/, "$1")
        .replaceAll("_", " ") === text(d.engine).toLowerCase(),
  },
  {
    doc: "docs/reference/entities.md",
    says: "the engine normalizes it to the plain air item",
    matches: (d) =>
      of(d, "toolOf", "offHandToolOf", "equipmentOf") &&
      text(d.skript).replace("0 airs", "air") === text(d.engine),
  },
  {
    doc: "docs/reference/expressions.md",
    says: "literals and command arguments are doubles under the engine",
    matches: (d) =>
      of(d, "math") &&
      d.probe.name.includes('"round"') &&
      d.inputs["args#2"] === "-2" &&
      // Skript leaves a whole number as it is; the engine rounds it to hundreds.
      text(d.skript) === d.inputs["args#1"] &&
      text(d.engine) === "0",
  },
];
