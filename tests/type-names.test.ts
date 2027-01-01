import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findItemNameIssues, formatItemNameIssue } from "../src/cli/type-names.js";
import { MATERIAL_NAMES } from "../src/cli/material-names.js";
import { give, giveItem, item, onJoin, player, script, emitIr } from "../src/index.js";
import type { ItemName } from "../src/index.js";

describe("findItemNameIssues", () => {
  it("accepts known material names in several spellings", () => {
    const root = {
      structures: [
        {
          steps: [
            { kind: "item", name: "diamond sword" },
            { nested: { kind: "item", name: "Diamond Sword" } },
          ],
        },
        { kind: "item", name: "diamond_sword" },
        { kind: "item", name: "  stone  " },
        { kind: "item", name: "stone   bricks" },
      ],
    };

    expect(findItemNameIssues(root)).toEqual([]);
  });

  it("accepts minecraft namespaces without warning", () => {
    const root = {
      namespaced: { kind: "item", name: "minecraft:stone_bricks" },
      namespacedSpaced: { kind: "item", name: "Minecraft:Stone Bricks" },
    };

    expect(findItemNameIssues(root)).toEqual([]);
  });

  it("warns, without failing the build, about a leading amount", () => {
    const issues = findItemNameIssues({ kind: "item", name: "3 stone" });

    expect(issues).toEqual([{ name: "3 stone", suggestions: [], hard: false, amount: true }]);
    expect(formatItemNameIssue("a.ts", issues[0]!)).toContain("withAmount()");
    const both = [
      { kind: "item", name: "stone" },
      { kind: "item", name: "3 stone" },
    ];
    expect(findItemNameIssues(both)).toHaveLength(1);
  });

  it("reports a near miss as a hard issue with a suggestion", () => {
    const issues = findItemNameIssues({
      structures: [{ kind: "item", name: "stnoe" }],
    });

    expect(issues).toHaveLength(1);
    expect(issues[0]?.name).toBe("stnoe");
    expect(issues[0]?.hard).toBe(true);
    expect(issues[0]?.suggestions[0]).toBe("stone");
  });

  it("suggests canonical names for a spaced near miss", () => {
    const issues = findItemNameIssues({
      structures: [{ kind: "item", name: "dimond sword" }],
    });

    expect(issues).toHaveLength(1);
    expect(issues[0]?.suggestions[0]).toBe("diamond sword");
  });

  it("reports a wholly unknown name with no suggestion", () => {
    const issues = findItemNameIssues({ kind: "item", name: "healing potion" });

    expect(issues).toEqual([{ name: "healing potion", suggestions: [], hard: false }]);
  });

  it("keeps the call-site location of the first occurrence", () => {
    const loc = { file: "scripts/main.ts", line: 7, column: 3 };
    const issues = findItemNameIssues({
      first: { kind: "item", name: "stnoe", loc },
      second: { kind: "item", name: "STNOE", loc: { file: "scripts/main.ts", line: 9, column: 1 } },
    });

    expect(issues).toHaveLength(1);
    expect(issues[0]?.loc).toEqual(loc);
  });

  it("dedupes repeated literal names", () => {
    const issues = findItemNameIssues({
      first: { kind: "item", name: "dimond sword" },
      second: { nested: { kind: "item", name: "dimond sword" } },
    });

    expect(issues).toHaveLength(1);
  });

  it("also checks give() item names", () => {
    const issues = findItemNameIssues({
      kind: "give",
      itemName: "dimond sword",
      loc: { file: "scripts/main.ts", line: 4, column: 5 },
    });

    expect(issues).toHaveLength(1);
    expect(issues[0]?.suggestions[0]).toBe("diamond sword");
    expect(findItemNameIssues({ kind: "give", itemName: "wooden sword" })).toEqual([]);
  });

  it("never fails the build for a near miss in give() or behind an amount", () => {
    for (const node of [
      { kind: "give", itemName: "diamonds" },
      { kind: "item", name: "3 stones" },
      { kind: "item", name: "3 diamonds" },
    ]) {
      const issues = findItemNameIssues(node);
      expect(issues).toHaveLength(1);
      expect(issues[0]?.hard).toBe(false);
      expect(issues[0]?.suggestions.length).toBeGreaterThan(0);
      expect(formatItemNameIssue("a.ts", issues[0]!)).toContain("warning: unknown");
    }
  });

  it("points a leading amount at the right place for give() and item()", () => {
    const hint = (node: unknown): string =>
      formatItemNameIssue("a.ts", findItemNameIssues(node)[0]!);
    expect(hint({ kind: "give", itemName: "3 stone" })).toContain("give()'s third argument");
    expect(hint({ kind: "item", name: "3 stone" })).toContain("use withAmount()");
  });

  it("keeps an item() typo an error when give() has the same typo first", () => {
    const issues = findItemNameIssues([
      { kind: "give", itemName: "stnoe" },
      { kind: "item", name: "stnoe" },
    ]);
    expect(issues.map((issue) => issue.hard)).toEqual([false, true]);
  });

  const compared = (name: string): unknown => ({
    kind: "equals",
    left: { kind: "typeOf", target: { kind: "player" } },
    right: { kind: "item", name },
  });

  it("warns about an entity type, even one close to an item name", () => {
    for (const name of ["zombie", "cow", "llama", "Text_Display", "ender crystal"]) {
      const [issue] = findItemNameIssues(compared(name));
      expect(issue).toMatchObject({ name, hard: false, entity: true });
      expect(formatItemNameIssue("a.ts", issue!)).toContain(
        `warning: "${name}" is an entity type, not an item`,
      );
    }
    expect(
      formatItemNameIssue("a.ts", findItemNameIssues(compared("zombified_piglin"))[0]!),
    ).toContain('str("zombie pigmans")');
    // An item, too: nothing to tell.
    expect(findItemNameIssues({ kind: "item", name: "armor stand" })).toEqual([]);
    expect(findItemNameIssues({ kind: "give", itemName: "cow" })[0]).not.toHaveProperty("entity");
  });

  it("fails for an entity type where an item is needed", () => {
    const cow = { kind: "item", name: "cow" };
    for (const needs of [
      { kind: "setBlockAt", location: { kind: "locationOf" }, block: cow },
      { kind: "setVar", variable: {}, value: { kind: "itemWithAmount", base: cow, amount: 2 } },
    ]) {
      const [issue, ...rest] = findItemNameIssues(needs);
      expect(rest).toEqual([]);
      expect(issue).toMatchObject({ name: "cow", hard: true });
      expect(issue).not.toHaveProperty("entity");
      expect(issue!.suggestions).toContain("bow");
    }
    // Used in both ways, it is reported for each.
    const both = findItemNameIssues([compared("cow"), { kind: "setSlot", item: cow }]);
    expect(both.map((issue) => issue.hard)).toEqual([false, true]);
    // Also when both use the same value.
    const shared = findItemNameIssues([
      { kind: "setVar", variable: {}, value: cow },
      { kind: "setSlot", item: cow },
    ]);
    expect(shared.map((issue) => issue.hard)).toEqual([false, true]);
  });

  it("looks through orElse to where its value goes", () => {
    const orElse = { kind: "otherwise", value: {}, fallback: { kind: "item", name: "cow" } };
    const hard = (node: unknown): boolean | undefined => findItemNameIssues(node)[0]?.hard;
    expect(hard({ kind: "setVar", variable: {}, value: orElse })).toBe(false);
    expect(hard({ kind: "setSlot", item: orElse })).toBe(true);
  });

  it("only warns about an item() that is shown in a message", () => {
    for (const kind of ["broadcast", "send", "sendActionBar"]) {
      const [issue] = findItemNameIssues({ kind, message: { kind: "item", name: "cow" } });
      expect(issue?.hard).toBe(false);
    }
  });

  it("ignores non-string item names and unrelated kinds", () => {
    const issues = findItemNameIssues({
      itemWithBadName: { kind: "item", name: 42 },
      unrelated: { kind: "not-item", name: "dimond sword" },
      itemWithoutName: { kind: "item" },
    });

    expect(issues).toEqual([]);
  });

  it("produces no issues for the item names used across examples/", () => {
    const examplesDir = join(dirname(fileURLToPath(import.meta.url)), "..", "examples");
    const names = new Set<string>();
    for (const entry of readdirSync(examplesDir)) {
      if (!entry.endsWith(".ts")) continue;
      const text = readFileSync(join(examplesDir, entry), "utf8");
      for (const match of text.matchAll(/\bitem\(\s*"([^"]+)"\s*\)/g)) {
        names.add(match[1] as string);
      }
      for (const line of text.split("\n")) {
        const m = /\bgive\(.*?"([^"]+)"/.exec(line);
        if (m !== null) names.add(m[1] as string);
      }
    }

    expect(names.size).toBeGreaterThan(0);
    for (const name of names) {
      expect(findItemNameIssues({ kind: "item", name }), name).toEqual([]);
      expect(findItemNameIssues({ kind: "give", itemName: name }), name).toEqual([]);
    }
  });
});

describe("ItemName list drift", () => {
  it("stays in sync with the canonical material names it derives from", () => {
    const srcDir = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
    const text = readFileSync(join(srcDir, "item-names.ts"), "utf8");
    const listed = new Set<string>();
    for (const match of text.matchAll(/^\s*\|?\s*"([^"]+)";?\s*$/gm)) {
      listed.add(match[1] as string);
    }
    const canonical = new Set(MATERIAL_NAMES.map((n) => n.toLowerCase().replace(/_/g, " ")));

    expect(listed).toEqual(canonical);
  });
});

describe("formatItemNameIssue", () => {
  it("renders an error with the call-site position and suggestion", () => {
    const message = formatItemNameIssue("scripts/main.ts", {
      name: "dimond sword",
      suggestions: ["diamond sword"],
      hard: true,
      loc: { file: "scripts/main.ts", line: 12, column: 9 },
    });

    expect(message).toContain("scripts/main.ts:12:9");
    expect(message).not.toContain("warning");
    expect(message).toContain("dimond sword");
    expect(message).toContain("diamond sword");
  });

  it("falls back to the source file when no location was captured", () => {
    const message = formatItemNameIssue("scripts/main.ts", {
      name: "healing potion",
      suggestions: [],
      hard: false,
    });

    expect(message).toContain("scripts/main.ts");
    expect(message).toContain("healing potion");
    expect(message).not.toContain("did you mean");
  });
});

describe("item() names (completion type + runtime)", () => {
  it("keeps accepting any string at runtime, unchanged", () => {
    const nameOf = (e: unknown): string => (e as { name: string }).name;
    expect(nameOf(item("stnoe"))).toBe("stnoe");
    expect(nameOf(item("stone bricks"))).toBe("stone bricks");
  });

  it("rejects a non-text name at build time instead of the engine", () => {
    const expr = { kind: "item", name: "stone" };
    expect(() => item(expr as never)).toThrow(TypeError);
    expect(() => item(expr as never)).toThrow("item() needs the name as text");
    expect(() => item(3 as never)).toThrow(TypeError);
  });

  it("captures the call site on the node (IR still strips it)", () => {
    const expr = item("stnoe") as unknown as { loc?: { file: string; line: number } };
    expect(expr.loc?.file).toContain("type-names.test");
    expect(typeof expr.loc?.line).toBe("number");

    const prog = script(onJoin([giveItem(player(), item("stone"))]));
    const ir = emitIr(prog);
    expect(ir).not.toContain('"loc"');
    expect(ir).toContain("stone");
  });
});

// Compile-time checks for the ItemName completion type. This
// function is never called; `pnpm typecheck` verifies it (the
// branding.test.ts convention).
function itemNameTypeChecks(dynamic: string): void {
  const stone: ItemName = "stone";
  const bricks: ItemName = "stone bricks";
  stone;
  bricks;
  // @ts-expect-error a misspelling is not a known ItemName
  const typo: ItemName = "stnoe";
  typo;

  item("stone bricks");
  item("stnoe");
  item(dynamic);
  give(player(), "diamond sword", 1);
  give(player(), dynamic, 1);
}
itemNameTypeChecks;
