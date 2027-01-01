import { describe, expect, it } from "vitest";
import { emit, emitIr, isEngineOnlyScript, str, variable } from "../src/index.js";
import { dbExecute } from "../src/addons/database/index.js";
import { skriptdbScript } from "../examples/skriptdb.js";
import { welcomeScript } from "../examples/welcome.js";

describe("skript-db builtin slice (phase 8, engine-only)", () => {
  it("skriptdb example is detected as engine-only, the v0 examples are not", () => {
    expect(isEngineOnlyScript(skriptdbScript)).toBe(true);
    expect(isEngineOnlyScript(welcomeScript)).toBe(false);
  });

  it("the IR carries skript-db as extension nodes of its addon", () => {
    const ir = JSON.parse(emitIr(skriptdbScript)) as {
      body: { kind: string; body: { kind: string; id?: string }[] }[];
      extensions?: unknown;
    };
    expect(ir.body.map((t) => t.kind)).toEqual([
      "command",
      "command",
      "command",
      "command",
      "command",
    ]);
    const ids = (n: number): string[] => ir.body[n]?.body.map((s) => s.id ?? s.kind) ?? [];
    // /dbsetup: set the data source, then two executes without a store.
    expect(ids(0)).toEqual([
      "setVar",
      "skript-ts-database:dbExecute",
      "skript-ts-database:dbExecute",
      "send",
    ]);
    // /dbadd: set, execute with a store, send.
    expect(ids(1)).toEqual(["setVar", "skript-ts-database:dbExecute", "send"]);
    // /dbbad ends by reporting the last error.
    expect(ids(4)).toEqual(["setVar", "skript-ts-database:dbExecute", "send"]);
    expect(ir.extensions).toEqual({ "skript-ts-database": "1.0.0" });
  });

  it("the IR carries the data source URL and the optional store variable", () => {
    const ir = JSON.parse(emitIr(skriptdbScript)) as {
      body: {
        body: {
          kind: string;
          value?: { kind: string; id?: string; args?: { url?: { kind: string; value?: string } } };
          args?: { store?: { kind: string; name?: string } };
        }[];
      }[];
    };
    const setNode = ir.body[0]?.body[0];
    expect(setNode?.value?.id).toBe("skript-ts-database:dataSource");
    expect(setNode?.value?.args?.url?.value).toBe("sqlite:skriptdb-test.db");
    const addExec = ir.body[1]?.body[1];
    expect(addExec?.args?.store).toEqual({ kind: "variable", name: "added" });
    const setupExec = ir.body[0]?.body[1];
    expect(setupExec?.args?.store).toBeUndefined();
  });

  it("the .sk emitter refuses engine-only constructs instead of guessing", () => {
    expect(() => emit(skriptdbScript)).toThrow(/engine-only/);
  });

  it("a lone dbExecute is already engine-only (no .sk form exists)", () => {
    expect(isEngineOnlyScript(welcomeScript)).toBe(false);
    const withDb = {
      kind: "script",
      body: [
        {
          kind: "command",
          name: "x",
          args: [],
          body: [dbExecute(variable("s"), str("select 1"))],
        },
      ],
    } as const;
    expect(isEngineOnlyScript(withDb)).toBe(true);
    const ir = JSON.parse(emitIr(withDb)) as { body: { body: { id?: string }[] }[] };
    expect(ir.body[0]?.body[0]?.id).toBe("skript-ts-database:dbExecute");
  });
});
