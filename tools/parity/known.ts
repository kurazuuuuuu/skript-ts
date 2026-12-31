/**
 * The differences that are meant to be, each with the place in the
 * documents that tells users about it.
 */
import type { Difference, Known } from "./compare.js";

/** The text of a result, without its type and the exact number. */
const text = (result: string): string => result.split("|").slice(2).join("|");
const of = ({ probe }: Difference, ...kinds: string[]): boolean => kinds.includes(probe.kind);

export const KNOWN: readonly Known[] = [
  {
    doc: "docs/reference/value-conversions.md",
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
