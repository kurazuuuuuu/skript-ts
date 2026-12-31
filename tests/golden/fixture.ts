import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * The expected output of a sample program, from tests/fixtures/.
 *
 * The files in this folder are named like the features' folders in
 * src/features/. A new feature adds `<feature>.test.ts` and its
 * fixtures, and changes no file that other features share:
 *
 *     expect(emit(npcsScript)).toBe(fixture("npcs.sk"));
 *     expect(emitIr(npcsScript)).toBe(fixture("npcs.ir.json")); // engine-only
 */
export function fixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url)), "utf8");
}
