import { describe, expect, it } from "vitest";
import { npcScript } from "../examples/npc.js";
import {
  emitIr,
  equals,
  fmt,
  isEngineOnlyScript,
  player,
  script,
  send,
  str,
} from "../src/index.js";
import {
  defineNpc,
  type NpcChoice,
  type NpcNode,
  type NpcOptions,
} from "../src/addons/npc/index.js";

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

/** Every object in the IR of an NPC's definitions, however it is written to the file. */
const nodesOf = (value: unknown): Record<string, unknown>[] =>
  value === null || typeof value !== "object"
    ? []
    : [
        ...(Array.isArray(value) ? [] : [value as Record<string, unknown>]),
        ...Object.values(value).flatMap(nodesOf),
      ];
const irOf = (npc: ReturnType<typeof loose>): { body: { id?: string; body: unknown[] }[] } =>
  JSON.parse(emitIr(script(...npc.definitions)));
const ofKind = (ir: unknown, kind: string) => nodesOf(ir).filter((node) => node.kind === kind);
/** The texts in it, and the names of variables and the like. */
const textsOf = (ir: unknown): unknown[] =>
  nodesOf(ir).flatMap((node) => Object.values(node).flat());

describe("defineNpc", () => {
  it("is engine-only, and made of ordinary events", () => {
    expect(isEngineOnlyScript(npcScript)).toBe(true);
    const talks = loose({ hello: { say: ["Hi"], choices: { bye: { label: "[Bye]", to: null } } } });
    expect(kinds(talks)).toEqual(["extEvent", "event", "extEvent"]);
    expect(kinds(loose({ hello: { say: ["Hi"] } }))).toEqual(["extEvent", "event"]);
  });

  it("points at the line that called defineNpc", () => {
    const { definitions } = loose({ hello: { say: ["Hi"] } });
    for (const { loc } of definitions) expect(loc?.file).toContain("npc.test.ts");
  });

  it("can be hurt by nobody and says its name before each line", () => {
    const ir = irOf(loose({ hello: { say: ["Hi"] } }));
    expect(nodesOf(ir)).toContainEqual(expect.objectContaining({ invulnerable: true }));
    expect(textsOf(ir)).toContain("&6Smith&r: ");
    expect(textsOf(ir)).toContain("npc_smith");
    expect(nodesOf(ir).filter((node) => "lookAtPlayers" in node)).toEqual([]);
    expect(nodesOf(JSON.parse(emitIr(npcScript)))).toContainEqual(
      expect.objectContaining({ lookAtPlayers: true }),
    );
  });

  it("has a name over its head, or a display with its role under the name", () => {
    const names = (npc: ReturnType<typeof loose>) => ofKind(irOf(npc), "setCustomName").length;
    const plain = loose({ hello: { say: ["Hi"] } });
    expect(names(plain)).toBe(1);
    expect(ofKind(irOf(plain), "setDisplay")).toEqual([]);
    const sign = { text: "Open", offset: [0, 3, 0] } as const;
    const titled = loose({ hello: { say: ["Hi"] } }, ["hello"], {
      role: "&7Smithy",
      displays: { sign },
    });
    expect(names(titled)).toBe(0);
    expect(ofKind(irOf(titled), "setDisplay")).toHaveLength(2);
    expect(() =>
      loose({ hello: { say: ["Hi"] } }, ["hello"], { role: "x", displays: { nameplate: sign } }),
    ).toThrow(/nameplate/);
  });

  it("waits between the lines only", () => {
    const waits = (say: string[], secondsPerLine?: number): number =>
      ofKind(
        irOf(
          loose(
            { hello: { say } },
            ["hello"],
            secondsPerLine === undefined ? {} : { secondsPerLine },
          ),
        ),
        "wait",
      ).length;
    expect(waits(["a"])).toBe(0);
    expect(waits(["a", "b", "c"])).toBe(2);
    expect(waits(["a", "b", "c"], 0)).toBe(0);
  });

  it("lets the script decide what a line looks like, how long and from how far", () => {
    const hello = { say: ["Hi"], choices: { yes: { label: "[Yes]", to: null } } };
    const ir = (options: Parameters<typeof loose>[2]) => irOf(loose({ hello }, ["hello"], options));
    const seconds = (value: number) =>
      expect.objectContaining({ seconds: expect.objectContaining({ kind: "number", value }) });
    const plain = ir({});
    expect(nodesOf(plain)).toContainEqual(seconds(60));
    expect(ofKind(plain, "distanceBetween")).not.toEqual([]);
    const own = ir({
      format: (line) => fmt("<Smith> ", line),
      secondsToChoose: 20,
      range: Infinity,
    });
    expect(textsOf(own)).toContain("<Smith> ");
    expect(textsOf(own)).not.toContain("&6Smith&r: ");
    expect(nodesOf(own)).toContainEqual(seconds(20));
    expect(ofKind(own, "distanceBetween")).toEqual([]);
    // Even then the first thing a choice does is to see whether the NPC is there.
    const handler = own.body.find(({ id }) => id === "skript-ts:choice");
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
    const ir = irOf(
      loose({ a: { say: ["A"], choices: both }, b: { say: ["B"], choices: both } }, ["a"], {
        open: () => [[equals(player(), str("x")), "a"], "b"],
      }),
    );
    expect(textsOf(ir)).toContain("smith/a");
    expect(textsOf(ir)).toContain("smith/b");
  });

  it("chooses the node after an answer when its statements are done", () => {
    const paying = (to: NpcChoice["to"]) =>
      loose(
        {
          ask: {
            say: ["Ask"],
            choices: { yes: { label: "[Yes]", to, run: [send(player(), "paying")] } },
          },
          thanks: { say: ["Thanks"] },
          wait: { say: ["Wait"] },
        },
        ["ask"],
      );
    const npc = paying((p) => [[equals(p, str("paid")), "thanks"], "wait"]);
    const handler = irOf(npc).body.find(({ id }) => id === "skript-ts:choice");
    const answer = JSON.stringify(handler);
    expect(answer.indexOf('"paying"')).toBeGreaterThan(0);
    expect(answer.indexOf('"paid"')).toBeGreaterThan(answer.indexOf('"paying"'));
    expect(ofKind(handler, "if")).toContainEqual(
      expect.objectContaining({
        then: [expect.objectContaining({ value: expect.objectContaining({ value: "thanks" }) })],
        else: [expect.objectContaining({ value: expect.objectContaining({ value: "wait" }) })],
      }),
    );
    expect(() => paying(() => ["thanks", "wait"])).toThrow(
      'the choice "yes" in "ask" can only end with a node without a condition',
    );
    expect(() => paying(() => ["thanks"])).toThrow('nothing leads to "wait"');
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
    expect(() =>
      defineNpc("smith", {
        ...place,
        open: () => ["hello"],
        dialog: {
          hello: {
            say: ["Hi"],
            // @ts-expect-error -- "og" is not in the dialog
            choices: { yes: { label: "[Yes]", to: (p) => [[equals(p, p), "og"], "go"] } },
          },
          go: { say: ["Go"] },
        },
      }),
    ).toThrow('names "og"');
    defineNpc("smith", {
      ...place,
      open: () => ["hello"],
      // @ts-expect-error -- "rnu" is not part of a choice
      dialog: { hello: { say: ["Hi"], choices: { yes: { label: "[Yes]", to: null, rnu: [] } } } },
    });
  });

  it("checks what the types cannot see", () => {
    const hello = { say: ["Hi"] };
    expect(() =>
      defineNpc("Smith", { ...place, open: () => ["hello"], dialog: { hello } }),
    ).toThrow('invalid npc id "Smith"');
    expect(() => loose({ Hello: hello }, ["Hello"])).toThrow('invalid node name "Hello"');
    expect(() => loose({ hello, lost: hello })).toThrow('nothing leads to "lost"');
    expect(() => loose({ hello, late: hello }, ["hello", "late"])).toThrow("open can only end");
    const lacking = { ...hello, choices: { yes: { label: "[Yes]" } as never } };
    expect(() => loose({ hello: lacking })).toThrow(
      'npc "smith": the choice "yes" in "hello" needs the node to go on with, or null',
    );
    const Yes = { label: "[Yes]", to: null };
    expect(() => loose({ hello: { ...hello, choices: { Yes } } })).toThrow('choice name "Yes"');
    expect(() => loose({ hello: { ...hello, choices: {} } })).toThrow(RangeError);
    for (const secondsPerLine of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => loose({ hello }, ["hello"], { secondsPerLine })).toThrow("secondsPerLine");
    }
  });
});
