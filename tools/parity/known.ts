/**
 * The differences that are meant to be, each with the place in the
 * documents that tells users about it.
 */
import type { Difference, Known } from "./compare.js";

/** The text of a result, without its type and the exact number. */
const text = (result: string): string => result.split("|").slice(2).join("|");
const type = (result: string): string => result.split("|")[0] as string;
const of = ({ probe }: Difference, ...kinds: string[]): boolean => kinds.includes(probe.kind);

/** The values that the engine holds as text and Skript does not. */
const NAMED = new Set([
  "dirt",
  "diamond sword",
  "air",
  "creative",
  "rain",
  "13:00",
  // The second one in there.
  "(5 dirt, diamond sword)",
]);
const NAMES = new Set(['"dirt"', '"creative"', '""']);
const inputs = (d: Difference): string[] => Object.values(d.inputs);
const CONVERSIONS = "docs/reference/value-conversions.md";
const ENTITIES = "docs/reference/entities.md";
const LISTS = "docs/reference/lists-and-loops.md";

/** No value, or the condition is false. */
const nothing = (result: string): boolean =>
  result === "-" || ["<none>", "<<none>>"].includes(text(result));
/** Only the engine has a result. */
const onlyEngine = (d: Difference): boolean => nothing(d.skript) && !nothing(d.engine);
/** The same type on both sides, with this done to Skript's text. */
const reads = (d: Difference, change: (skript: string) => string): boolean =>
  type(d.skript) === type(d.engine) && change(text(d.skript)) === text(d.engine);

/** Skript reads these block values as 0 airs; the engine keeps the largest whole number. */
const INFINITE_BLOCKS = new Map([
  ["grass block", "=grass block|<none>|2147483647 grass blocks"],
  ["chest block", "=chest|<none>|2147483647 chests"],
]);

/** The engine's result for a chest inventory that Skript ended the script on. */
const chestResult = (form: string): string | undefined =>
  form === "text"
    ? "=<none>|<none>|<inventory of <none>>"
    : form === "variable" || form === "direct"
      ? "=chest inventory|<none>|inventory of <none>"
      : undefined;

/** The result of a crafting grid name, or custom name, that Skript prints as a language key. */
const craftingName = (d: Difference): boolean => {
  if (!of(d, "nameOf", "customNameOf") || d.inputs["target"] !== "player's inventory") return false;
  const textForm = d.probe.form === "text";
  const singleForm = d.probe.form === "variable" || d.probe.form === "direct";
  if (!textForm && !singleForm) return false;
  const skript = textForm
    ? "=<none>|<none>|<<lang:container.crafting>>"
    : "=<none>|<none>|<lang:container.crafting>";
  if (d.skript !== skript) return false;
  // The engine type of these is text, which untyped() turns into <none> because Skript has no type.
  if (of(d, "nameOf")) {
    return d.engine === (textForm ? "=<none>|<none>|<Crafting>" : "=<none>|<none>|Crafting");
  }
  return d.engine === (textForm ? "=<none>|<none>|<<none>>" : "-");
};

const COMPARISONS = ["equals", "notEquals", "greaterOrEqual", "lessOrEqual", "contains"];
const TEXT_EXPRESSIONS = [
  "arith",
  "bossBar",
  "charAt",
  "coloredText",
  "endsWith",
  "firstChars",
  "formattedText",
  "joinText",
  "keyedBossBar",
  "keyedBossBarOf",
  "lastChars",
  "lowerCase",
  "splitText",
  "startsWith",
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
  "listSize",
  "typeOf",
];
/** With an item written straight into them; the types refuse all of these. */
const MISREAD = [
  "experienceOf",
  "foodLevelOf",
  "formattedText",
  "levelOf",
  "lowerCase",
  "slotIndexOf",
  "upperCase",
];

export const KNOWN: readonly Known[] = [
  {
    doc: CONVERSIONS,
    says: "a game mode, a weather and a clock time are texts in the engine",
    matches: (d) =>
      (onlyEngine(d) && of(d, ...TEXT_EXPRESSIONS) && inputs(d).some((name) => NAMED.has(name))) ||
      (of(d, ...COMPARISONS) &&
        inputs(d).some((name) => NAMED.has(name)) &&
        inputs(d).some((name) => NAMES.has(name))) ||
      (of(d, "contains") && d.inputs["container"] === "13:00") ||
      (of(d, "itemWithName") &&
        NAMED.has(d.inputs["name"] ?? "") &&
        text(d.engine).includes(d.inputs["name"] ?? "")),
  },
  {
    doc: CONVERSIONS,
    says: "works in the engine where an item is expected",
    matches: (d) =>
      onlyEngine(d) && of(d, "itemWithName", ...ITEM_EXPRESSIONS) && inputs(d).includes('"dirt"'),
  },
  {
    doc: CONVERSIONS,
    says: "An entity, a block or an item equals the text of its type",
    matches: (d) =>
      of(d, ...COMPARISONS) && inputs(d).includes("5 dirt") && inputs(d).includes('"dirt"'),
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
    matches: (d) =>
      of(d, "itemWithAmount") &&
      /^0 .*s( named .*)?$/.test(text(d.skript)) &&
      ["0 airs", "air"].includes(text(d.engine)),
  },
  {
    doc: CONVERSIONS,
    says: '`withAmount(item("air"), 3)` prints `3 airs` in Skript',
    matches: (d) =>
      of(d, "itemWithAmount") && reads(d, (said) => said.replace(/^\d+ airs$/, "air")),
  },
  {
    doc: CONVERSIONS,
    says: "An infinite amount of a block is `0 airs` in Skript",
    matches: (d) =>
      of(d, "itemWithAmount") &&
      d.inputs["amount"] === "1/0" &&
      d.skript === "=air|<none>|0 airs" &&
      d.engine === INFINITE_BLOCKS.get(d.inputs["base"] ?? ""),
  },
  {
    doc: CONVERSIONS,
    says: "With an empty hand kept in a variable it is true in Skript",
    matches: (d) => of(d, "hasItem") && d.inputs["item"] === "empty hand" && nothing(d.engine),
  },
  {
    doc: CONVERSIONS,
    says: "For an air block Skript says `0` or `1`",
    sometimes: true,
    matches: (d) =>
      of(d, "amountOf") && inputs(d).includes("air block") && /^<?1>?$/.test(text(d.engine)),
  },
  {
    doc: CONVERSIONS,
    says: "inside `fmt()` it prints `<lang:entity.minecraft.cow>`",
    // Compared as words: <lang:entity.minecraft.armor_stand> and "Armor Stand".
    matches: (d) => {
      const words = /<lang:(?:entity|block|item)\.minecraft\.(\w+)(?:\.\w+)?>/.exec(text(d.skript));
      return (
        of(d, "nameOf") &&
        words !== null &&
        text(d.skript).replace(words[0], (words[1] as string).replaceAll("_", " ")) ===
          text(d.engine).toLowerCase()
      );
    },
  },
  {
    doc: CONVERSIONS,
    says: "prints `<lang:container.crafting>` in Skript",
    matches: craftingName,
  },
  {
    doc: ENTITIES,
    says: "the engine normalizes it to the plain air item",
    matches: (d) =>
      of(d, "toolOf", "offHandToolOf", "equipmentOf", "otherwise", "tableGet") &&
      reads(d, (said) => said.replace("0 airs", "air")),
  },
  {
    doc: "docs/reference/events.md",
    says: "In Skript the type of an entity's type is that type again",
    matches: (d) =>
      of(d, "typeOf") && type(d.engine) === "=<none>" && text(d.skript) === text(d.engine),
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
  {
    doc: LISTS,
    says: "Skript asks for every one of them, and the engine for none",
    matches: (d) =>
      d.probe.form === "list" &&
      nothing(d.engine) &&
      (of(d, "canHoldItem", "chunkLoaded", "isOnline", "isOp") ||
        (of(d, "equipmentOf") && text(d.skript) === "0 airs")),
  },
  {
    doc: "docs/reference/items.md",
    says: "while Skript ends the script there",
    matches: (d) =>
      of(d, "chestInventory") && d.skript === "!" && d.engine === chestResult(d.probe.form),
  },
  {
    doc: "docs/reference/items.md",
    says: "Skript reads `3 stone` as a stack of 3",
    matches: (d) =>
      of(d, "item") &&
      d.probe.name.includes('"3 dirt"') &&
      d.skript === "=dirt|<none>|3 dirts" &&
      d.engine === "=<none>|<none>|3 dirt",
  },
  {
    doc: "docs/parity.md",
    says: "Skript takes the two for something else",
    matches: (d) => d.probe.form === "direct" && of(d, ...MISREAD) && d.engine === "-",
  },
];
