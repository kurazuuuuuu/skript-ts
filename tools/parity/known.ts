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
    matches: (d) => of(d, "nameOf") && /<lang:(entity|block|item)\./.test(d.skript),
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
      of(d, "math") && d.probe.name.includes('"round"') && d.inputs["args#2"] === "-2",
  },
];
