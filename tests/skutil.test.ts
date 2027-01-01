import { describe, expect, it } from "vitest";
import { emit, emitIr, isEngineOnlyScript, str, variable } from "../src/index.js";
import { fileAppend, fileContents } from "../src/addons/files/index.js";
import { skutilScript } from "../examples/skutil.js";
import { welcomeScript } from "../examples/welcome.js";

describe("skUtilities builtin slice (phase 9, engine-only)", () => {
  it("skutil example is detected as engine-only, the v0 examples are not", () => {
    expect(isEngineOnlyScript(skutilScript)).toBe(true);
    expect(isEngineOnlyScript(welcomeScript)).toBe(false);
  });

  it("the IR carries the file core as builtin extension nodes (namespace skript-ts)", () => {
    const ir = JSON.parse(emitIr(skutilScript)) as {
      body: {
        kind: string;
        body: { kind: string; id?: string; cond?: { kind: string; id?: string } }[];
      }[];
      extensions?: unknown;
    };
    const ids = (n: number): string[] => ir.body[n]?.body.map((s) => s.id ?? s.kind) ?? [];
    expect(ir.body.map((t) => t.kind)).toEqual([
      "command",
      "command",
      "command",
      "command",
      "command",
      "command",
      "command",
    ]);
    // /filecreate: delete, create the directory, create the file,
    // then branch on the exists condition.
    expect(ids(0)).toEqual([
      "skript-ts:fileDelete",
      "skript-ts:dirCreate",
      "skript-ts:fileCreate",
      "if",
    ]);
    expect(ir.body[0]?.body[3]?.cond?.id).toBe("skript-ts:fileExists");
    // /filelog: append the argument, then report the line count.
    expect(ids(1)).toEqual(["skript-ts:fileAppend", "send"]);
    // /fileescape writes outside the root and checks existence.
    expect(ids(6)).toEqual(["skript-ts:fileWrite", "if"]);
    // Builtins ship with the engine: no extensions record.
    expect(ir.extensions).toBeUndefined();
  });

  it("the IR carries the paths as text expressions", () => {
    const ir = JSON.parse(emitIr(skutilScript)) as {
      body: {
        body: {
          id?: string;
          args?: { path?: { kind: string; value?: string }; text?: { kind: string } };
        }[];
      }[];
    };
    const create = ir.body[0]?.body[2];
    expect(create?.args?.path).toEqual({ kind: "string", value: "logs/visits.txt" });
    const dirNode = ir.body[0]?.body[1];
    expect(dirNode?.args?.path).toEqual({ kind: "string", value: "logs" });
    const append = ir.body[1]?.body[0];
    expect(append?.id).toBe("skript-ts:fileAppend");
    // The appended text is a one-part format wrapping the command argument.
    expect(append?.args?.text?.kind).toBe("format");
    const parts = (append?.args?.text as { parts?: { kind: string }[] } | undefined)?.parts;
    expect(parts?.[0]?.kind).toBe("argument");
  });

  it("the .sk emitter refuses engine-only constructs instead of guessing", () => {
    expect(() => emit(skutilScript)).toThrow(/engine-only/);
  });

  it("a lone file expression or statement is already engine-only (no .sk form exists)", () => {
    const withRead = {
      kind: "script",
      body: [
        {
          kind: "command",
          name: "x",
          args: [],
          body: [{ kind: "setVar", variable: variable("v"), value: fileContents(str("a.txt")) }],
        },
      ],
    } as const;
    expect(isEngineOnlyScript(withRead)).toBe(true);
    const withAppend = {
      kind: "script",
      body: [
        {
          kind: "command",
          name: "x",
          args: [],
          body: [fileAppend(str("a.txt"), str("hi"))],
        },
      ],
    } as const;
    expect(isEngineOnlyScript(withAppend)).toBe(true);
    const ir = JSON.parse(emitIr(withAppend)) as { body: { body: { id?: string }[] }[] };
    expect(ir.body[0]?.body[0]?.id).toBe("skript-ts:fileAppend");
  });
});
