// tools/parity compares Skript and the engine on a server, by hand. What
// needs no server is checked here: a new expression or condition that the
// tool does not know how to call fails, instead of being left out quietly.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { emit } from "../src/emit.js";
import { emitIr } from "../src/ir.js";
import { readCatalog } from "../tools/parity/catalog.js";
import { styledText } from "../tools/parity/chat.js";
import { compare, readable, type Difference, type Known } from "../tools/parity/compare.js";
import { NOT_CALLED, VOLATILE } from "../tools/parity/config.js";
import { KNOWN } from "../tools/parity/known.js";
import { buildProgram } from "../tools/parity/program.js";
import { cell, type Outcome } from "../tools/parity/runtime.js";

const root = join(import.meta.dirname, "..");
const catalog = readCatalog(root);
const kinds = catalog.map(({ kind }) => kind);

const outcome = (results: Record<string, string>): Outcome => ({
  passes: [results, results],
  errors: [],
  exceptions: [],
});

describe("parity: the catalog", () => {
  it("finds the expressions and conditions with their fields", () => {
    expect(catalog.length).toBeGreaterThan(100);
    expect(catalog.find(({ kind }) => kind === "slotItem")).toMatchObject({
      section: "expr",
      slots: [
        { name: "inventory", type: "expr" },
        { name: "slot", type: "expr" },
      ],
    });
    expect(catalog.find(({ kind }) => kind === "startsWith")?.section).toBe("cond");
  });

  it("has every kind that the configuration names", () => {
    const named = [...Object.keys(NOT_CALLED), ...Object.keys(VOLATILE)];
    expect(named.filter((kind) => !kinds.includes(kind))).toEqual([]);
  });
});

describe("parity: the program", () => {
  // Throws for a new kind with a field that has no values to try.
  const program = buildProgram(catalog);

  it("calls every kind or says why not", () => {
    const called = new Set(program.probes.map(({ kind }) => kind));
    expect(kinds.filter((kind) => !called.has(kind) && !program.skipped.has(kind))).toEqual([]);
  });

  it("has a form for both runtimes", () => {
    expect(emit(program.script)).toContain("command /paritysetup <offline player>:");
    expect(() => emitIr(program.script)).not.toThrow();
  });
});

describe("parity: the comparison", () => {
  const program = buildProgram(catalog.filter(({ kind }) => kind === "healthOf"));
  const source = emit(program.script);
  const column = (name: string): number => (program.probes[0]?.columns.indexOf(name) ?? -1) + 1;
  const health = (value: string): string => `=<none>|${value}000000|${value}`;

  it("reports what differs, and not what is known", () => {
    const skript = outcome({
      [cell(0, 1, column("player"))]: health("20"),
      [cell(0, 1, column("cow"))]: health("10"),
    });
    const engine = outcome({
      [cell(0, 1, column("player"))]: health("20"),
      [cell(0, 1, column("cow"))]: health("9"),
      [cell(0, 1, column("dirt"))]: health("1"),
    });
    const cow: Known = { doc: "", says: "", matches: ({ inputs }) => inputs["target"] === "cow" };
    const { differences, known } = compare(program, source, { skript, engine }, [cow]);
    expect(differences).toMatchObject([
      { inputs: { target: "dirt" }, skript: "-", engine: health("1") },
    ]);
    expect(known.get(cow)).toHaveLength(1);
  });

  it("does not compare a line that Skript could not read", () => {
    const read = source.split("\n").findIndex((text) => text.includes("health of {_slot0}")) + 1;
    const skript = { ...outcome({}), errors: [{ line: read, message: "no" }] };
    const engine = outcome({ [cell(0, 1, 1)]: health("1") });
    const { differences, unread } = compare(program, source, { skript, engine }, []);
    expect(differences).toEqual([]);
    expect([...unread.keys()]).toEqual(["healthOf(target), variable"]);
  });

  it("leaves out the whole probe when its one line is refused, and not one column", () => {
    // Before that line some values are left out, in an `if` about the column as well.
    const rounds = buildProgram(catalog.filter(({ kind }) => kind === "math"));
    const text = emit(rounds.script);
    const index = rounds.probes.findIndex(
      ({ name, form }) => name === 'math(args#1, args#2) "round"' && form === "variable",
    );
    const line = text.split("\n").findIndex((l) => l.includes("round({_slot0}, {_slot1})")) + 1;
    const skript = { ...outcome({}), errors: [{ line, message: "no" }] };
    const engine = outcome({ [cell(index, 1, 1)]: "=<none>|0|0" });
    expect(compare(rounds, text, { skript, engine }, []).differences).toEqual([]);
  });

  it("says what it gave up on, and does not compare the rest", () => {
    const skript = outcome({ "0:stopped": "1:3" });
    const engine = outcome({ [cell(0, 1, 2)]: health("1"), [cell(0, 1, 3)]: health("1") });
    const { differences, stopped } = compare(program, source, { skript, engine }, []);
    const inFirst = differences.filter(({ probe }) => probe === program.probes[0]);
    expect(inFirst).toHaveLength(1);
    const columns = program.probes[0]?.columns.length;
    expect(stopped).toEqual([
      `healthOf(target), variable: skript, row 1 of 1, column 3 of ${columns}`,
    ]);
  });

  it("puts a result into words", () => {
    expect(readable("-", "expr")).toBe("no value");
    expect(readable("-", "cond")).toBe("false");
    expect(readable("?||T", "cond")).toBe("true");
    expect(readable("*2||a and b", "expr")).toBe('2 values: "a and b"');
    expect(readable("-\0?||T", "cond")).toBe("false, then true");
    expect(readable("=dirt|<none>|3 dirts", "expr")).toBe('dirt "3 dirts"');
  });

  it("reads the text and the styles of a chat message", () => {
    expect(styledText({ text: "a", extra: [{ text: "b" }] })).toBe("ab");
    expect(styledText({ text: "", extra: [{ text: "b", color: "red" }] })).toContain("red");
  });
});

describe("parity: the known differences", () => {
  it.each(KNOWN.map(({ doc, says }) => [doc, says]))("%s says: %s", (doc, says) => {
    const flat = (file: string): string =>
      readFileSync(join(root, file), "utf8").replace(/\s+/g, " ");
    expect(flat(doc)).toContain(says);
  });

  const entry = (says: string): Known => {
    const found = KNOWN.find((known) => known.says === says);
    if (found === undefined) throw new Error(`no known entry: ${says}`);
    return found;
  };
  const difference = (
    probe: Pick<Difference["probe"], "kind" | "name" | "form">,
    inputs: Record<string, string>,
    skript: string,
    engine: string,
  ): Difference => ({
    probe: {
      command: "parity1",
      number: 1,
      section: "expr",
      rows: ["-"],
      columns: ["-"],
      fields: {},
      ...probe,
    },
    inputs,
    skript,
    engine,
  });

  it.each([
    ["grass block", "=grass block|<none>|2147483647 grass blocks"],
    ["chest block", "=chest|<none>|2147483647 chests"],
  ])("checks the engine value and type of an infinite %s", (base, engine) => {
    const infinite = entry("An infinite amount of a block is `0 airs` in Skript");
    const probe = {
      kind: "itemWithAmount",
      name: "itemWithAmount(base, amount)",
      form: "variable" as const,
    };
    const good = difference(probe, { base, amount: "1/0" }, "=air|<none>|0 airs", engine);
    expect(infinite.matches(good)).toBe(true);
    expect(infinite.matches({ ...good, engine: engine.replace("2147483647", "0") })).toBe(false);
    expect(infinite.matches({ ...good, engine: engine.replace(/^=[^|]+/, "=air") })).toBe(false);
    expect(infinite.matches({ ...good, skript: "=dirt|<none>|0 airs" })).toBe(false);
  });

  it("checks the engine name and missing custom name of the crafting grid", () => {
    const crafting = entry("prints `<lang:container.crafting>` in Skript");
    const nameProbe = { kind: "nameOf", name: "nameOf(target)", form: "variable" as const };
    const customProbe = {
      kind: "customNameOf",
      name: "customNameOf(target)",
      form: "variable" as const,
    };
    const inputs = { target: "player's inventory" };
    const name = difference(
      nameProbe,
      inputs,
      "=<none>|<none>|<lang:container.crafting>",
      "=<none>|<none>|Crafting",
    );
    expect(crafting.matches(name)).toBe(true);
    expect(crafting.matches({ ...name, engine: "=<none>|<none>|<lang:container.crafting>" })).toBe(
      false,
    );
    expect(crafting.matches({ ...name, engine: "=<none>|<none>|Chest" })).toBe(false);
    expect(crafting.matches({ ...name, engine: "=text|<none>|Crafting" })).toBe(false);
    expect(crafting.matches({ ...name, inputs: { target: "dirt" } })).toBe(false);

    const custom = difference(customProbe, inputs, "=<none>|<none>|<lang:container.crafting>", "-");
    expect(crafting.matches(custom)).toBe(true);
    expect(
      crafting.matches({ ...custom, engine: "=<none>|<none>|<lang:container.crafting>" }),
    ).toBe(false);

    const nameText = difference(
      { ...nameProbe, form: "text" },
      inputs,
      "=<none>|<none>|<<lang:container.crafting>>",
      "=<none>|<none>|<Crafting>",
    );
    expect(crafting.matches(nameText)).toBe(true);
    expect(crafting.matches({ ...nameText, engine: "=<none>|<none>|Crafting" })).toBe(false);

    const customText = difference(
      { ...customProbe, form: "text" },
      inputs,
      "=<none>|<none>|<<lang:container.crafting>>",
      "=<none>|<none>|<<none>>",
    );
    expect(crafting.matches(customText)).toBe(true);
    expect(crafting.matches({ ...customText, engine: "-" })).toBe(false);
  });

  it.each([
    ["variable", "=chest inventory|<none>|inventory of <none>"],
    ["direct", "=chest inventory|<none>|inventory of <none>"],
    ["text", "=<none>|<none>|<inventory of <none>>"],
  ] as const)(
    "checks the engine chest inventory when Skript ends the script (%s)",
    (form, engine) => {
      const chest = entry("while Skript ends the script there");
      const probe = { kind: "chestInventory", name: "chestInventory(rows)", form };
      const good = difference(probe, { rows: "0" }, "!", engine);
      expect(chest.matches(good)).toBe(true);
      expect(
        chest.matches({
          ...good,
          engine: engine.replace("inventory of <none>", "inventory of Alex"),
        }),
      ).toBe(false);
      expect(chest.matches({ ...good, engine: "=text|<none>|inventory of <none>" })).toBe(false);
      expect(chest.matches({ ...good, skript: "-" })).toBe(false);
    },
  );

  it('checks the engine text and stack of item("3 dirt")', () => {
    const item = entry("Skript reads `3 stone` as a stack of 3");
    const probe = { kind: "item", name: 'item() "3 dirt"', form: "variable" as const };
    const good = difference(probe, {}, "=dirt|<none>|3 dirts", "=<none>|<none>|3 dirt");
    expect(item.matches(good)).toBe(true);
    expect(item.matches({ ...good, engine: "=text|<none>|3 dirt" })).toBe(false);
    expect(item.matches({ ...good, engine: "=<none>|<none>|3 dirts" })).toBe(false);
    expect(item.matches({ ...good, engine: "=dirt|<none>|3 dirts" })).toBe(false);
    expect(item.matches({ ...good, skript: "=dirt|<none>|3 dirt" })).toBe(false);
    expect(item.matches({ ...good, probe: { ...good.probe, name: 'item() "stone"' } })).toBe(false);
  });
});
