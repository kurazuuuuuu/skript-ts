import { describe, expect, it } from "vitest";
import { npcScript } from "../examples/npc.js";
import {
  defineNpc,
  emitIr,
  equals,
  fmt,
  isEngineOnlyScript,
  player,
  script,
  str,
} from "../src/index.js";
import type { NpcNode, NpcOptions } from "../src/index.js";

// The conversation itself runs on the server (examples/behavior/npc.behavior.ts).

const place = { at: [0, 64, 0], name: "&6Smith" } as const;

/** A dialog the types know nothing about, as if it came from a file. */
const loose = (
  dialog: Record<string, NpcNode>,
  open: string[] = ["hello"],
  options: Partial<NpcOptions<Record<string, NpcNode>>> = {},
) => defineNpc("smith", { ...place, open: () => open, dialog, ...options });

const kinds = (npc: { definitions: readonly { kind: string }[] }) =>
  npc.definitions.map(({ kind }) => kind);

describe("defineNpc", () => {
  it("is engine-only, and made of ordinary events", () => {
    expect(isEngineOnlyScript(npcScript)).toBe(true);
    const talks = loose({ hello: { say: ["Hi"], choices: { bye: { label: "[Bye]", to: null } } } });
    expect(kinds(talks)).toEqual(["extEvent", "event", "extEvent"]);
    expect(kinds(loose({ hello: { say: ["Hi"] } }))).toEqual(["extEvent", "event"]);
  });

  it("can be hurt by nobody and says its name before each line", () => {
    const ir = emitIr(script(...loose({ hello: { say: ["Hi"] } }).definitions));
    expect(ir).toContain('"invulnerable": true');
    expect(ir).toContain('"&6Smith&r: "');
    expect(ir).toContain('"npc_smith"');
  });

  it("waits between the lines only", () => {
    const waits = (say: string[], secondsPerLine?: number): number =>
      emitIr(
        script(
          ...loose(
            { hello: { say } },
            ["hello"],
            secondsPerLine === undefined ? {} : { secondsPerLine },
          ).definitions,
        ),
      ).split('"kind": "wait"').length - 1;
    expect(waits(["a"])).toBe(0);
    expect(waits(["a", "b", "c"])).toBe(2);
    expect(waits(["a", "b", "c"], 0)).toBe(0);
  });

  it("lets the script decide what a line looks like, how long and from how far", () => {
    const hello = { say: ["Hi"], choices: { yes: { label: "[Yes]", to: null } } };
    const ir = (options: Parameters<typeof loose>[2]): string =>
      emitIr(script(...loose({ hello }, ["hello"], options).definitions));
    const plain = ir({});
    expect(plain).toMatch(/"seconds": \{\s*"kind": "number",\s*"value": 60/);
    expect(plain).toContain('"kind": "distanceBetween"');
    const own = ir({
      format: (line) => fmt("<Smith> ", line),
      secondsToChoose: 20,
      range: Infinity,
    });
    expect(own).toContain('"<Smith> "');
    expect(own).not.toContain('"&6Smith&r: "');
    expect(own).toMatch(/"seconds": \{\s*"kind": "number",\s*"value": 20/);
    expect(own).not.toContain('"kind": "distanceBetween"');
    // Even then the first thing a choice does is to see whether the NPC is there.
    const { body } = JSON.parse(own) as { body: { id?: string; body: unknown[] }[] };
    const handler = body.find(({ id }) => id === "skript-ts:choice");
    expect(handler?.body[0]).toMatchObject({
      kind: "if",
      cond: { kind: "not", cond: { kind: "isSet", target: { id: "skript-ts:actor" } } },
    });
    for (const range of [0, -1, Number.NaN]) expect(() => ir({ range })).toThrow("range");
    // Also while there is nothing to choose.
    expect(() => loose({ bye: { say: ["Bye"] } }, ["bye"], { secondsToChoose: 0 })).toThrow(
      "secondsToChoose",
    );
  });

  it("takes an answer only from the node that offered it", () => {
    const both = { yes: { label: "[Yes]", to: null } };
    const ir = emitIr(
      script(
        ...loose({ a: { say: ["A"], choices: both }, b: { say: ["B"], choices: both } }, ["a"], {
          open: () => [[equals(player(), str("x")), "a"], "b"],
        }).definitions,
      ),
    );
    expect(ir).toContain('"smith/a"');
    expect(ir).toContain('"smith/b"');
  });

  it("checks names of nodes while typing", () => {
    const dialog = {
      hello: { say: ["Hi"], choices: { yes: { label: "[Yes]", to: "go" } } },
      go: { say: ["Go"] },
    } as const;
    defineNpc("smith", { ...place, open: () => ["hello"], dialog });
    expect(() =>
      // @ts-expect-error -- "helo" is not in the dialog
      defineNpc("smith", { ...place, open: () => ["helo"], dialog }),
    ).toThrow('open names "helo", which is not in the dialog');
    expect(() =>
      // @ts-expect-error -- neither with a condition
      defineNpc("smith", { ...place, open: (p) => [[equals(p, p), "helo"], "hello"], dialog }),
    ).toThrow('open names "helo"');
    expect(() =>
      defineNpc("smith", {
        ...place,
        open: () => ["hello"],
        dialog: {
          // @ts-expect-error -- "og" is not in the dialog
          hello: { say: ["Hi"], choices: { yes: { label: "[Yes]", to: "og" } } },
          go: { say: ["Go"] },
        },
      }),
    ).toThrow('the choice "yes" in "hello" names "og", which is not in the dialog');
  });

  it("checks what the types cannot see", () => {
    const hello = { say: ["Hi"] };
    expect(() =>
      defineNpc("Smith", { ...place, open: () => ["hello"], dialog: { hello } }),
    ).toThrow('invalid npc id "Smith"');
    expect(() => loose({ Hello: hello }, ["Hello"])).toThrow('invalid node name "Hello"');
    expect(() => loose({ hello, lost: hello })).toThrow('nothing leads to "lost"');
    expect(() => loose({ hello, late: hello }, ["hello", "late"])).toThrow("open can only end");
    const Yes = { label: "[Yes]", to: null };
    expect(() => loose({ hello: { ...hello, choices: { Yes } } })).toThrow('choice name "Yes"');
    expect(() => loose({ hello: { ...hello, choices: {} } })).toThrow(RangeError);
    for (const secondsPerLine of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => loose({ hello }, ["hello"], { secondsPerLine })).toThrow("secondsPerLine");
    }
  });
});
