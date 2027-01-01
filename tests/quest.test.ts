import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { questScript, trial } from "../examples/quest.js";
import { typescriptBinPath } from "../src/cli/toolchain.js";
import {
  asItem,
  asPlayer,
  attacker,
  defineExtension,
  deleteVar,
  emit,
  eventPlayer,
  fmt,
  give,
  giveItem,
  ifElse,
  isEngineOnlyScript,
  isOp,
  isSet,
  item,
  localVar,
  onJoin,
  player,
  replaceAllIn,
  script,
  send,
  set,
  setItemName,
  str,
  variable,
  when,
  whileLoop,
  withAmount,
  withName,
} from "../src/index.js";
import type { ItemExpr, PlayerExpr, Stmt } from "../src/index.js";
import { defineNpc, type NpcOptions } from "../src/addons/npc/index.js";
import { defineQuest, type Quest } from "../src/addons/quest/index.js";
import { dbExecute } from "../src/addons/database/index.js";
import { fixture } from "./golden/fixture.js";

const reward = (p: PlayerExpr): Stmt[] => [send(p, "done")];

function simple(options: { reward?: (p: PlayerExpr) => Stmt[] } = {}) {
  return defineQuest("errand", {
    title: "Errand",
    first: "gather",
    stages: {
      gather: { goal: "Gather wood", count: 2, next: "report" },
      report: { goal: "Report", next: "done" },
    },
    reward: options.reward ?? reward,
  });
}

const sk = (quest: Pick<Quest<unknown>, "definitions">): string =>
  emit(script(...quest.definitions));

/** The lines of one generated function. */
function body(text: string, name: string): string {
  const found = text.split(/\n(?=\S)/).find((part) => part.startsWith(`function ${name}(`));
  if (found === undefined) throw new Error(`no function ${name}`);
  return found;
}

describe("defineQuest: output", () => {
  it("emits the sample, which runs in both runtimes", () => {
    expect(emit(questScript)).toBe(fixture("quest.sk"));
    expect(isEngineOnlyScript(questScript)).toBe(false);
  });

  it("saves the stage before it pays the reward", () => {
    const finish = body(sk(trial), "quest_smith_trial_finish");
    const saved = finish.indexOf('to "done"');
    expect(saved).toBeGreaterThan(finish.lastIndexOf("can't hold"));
    expect(finish.indexOf("give ")).toBeGreaterThan(saved);
  });

  it("checks only items given directly in the reward", () => {
    const finish = (r: (p: PlayerExpr) => Stmt[]): string =>
      body(sk(simple({ reward: r })), "quest_errand_finish");
    expect(finish(reward)).not.toContain("can't hold");
    expect(finish((p) => [ifElse(isOp(p), [give(p, "dirt", 1)])])).not.toContain("can't hold");
    expect(finish((p) => [giveItem(p, withAmount(item("dirt"), 2))])).toContain("can't hold");
  });

  it("drops what may be more than a stack in stacks", () => {
    const finish = (given: ItemExpr): string =>
      body(sk(simple({ reward: (p) => [giveItem(p, given)] })), "quest_errand_finish");
    expect(finish(withAmount(item("dirt"), 64))).not.toContain("while");
    expect(finish(withName(item("dirt"), str("x")))).not.toContain("while");
    expect(finish(withAmount(item("dirt"), 65))).toContain(
      "while amount of {_quest_item1} is greater than 64:",
    );
    expect(finish(asItem(variable("prize")))).toContain("while");
  });

  it("waits for room only for what an empty inventory could hold", () => {
    expect(body(sk(trial), "quest_smith_trial_finish")).toContain(
      `    if chest inventory with 4 rows can hold {_quest_item1}:
        if {_p} can't hold {_quest_item1}:
            set {_quest_fits} to false
`,
    );
  });

  it("leaves items for somebody else alone", () => {
    const other = asPlayer(variable("partner"));
    const finish = body(
      sk(simple({ reward: () => [give(other, "dirt", 1), giveItem(other, item("stone"))] })),
      "quest_errand_finish",
    );
    expect(finish).toContain("give 1 dirt to {partner}");
    expect(finish).toContain("give stone to {partner}");
    expect(finish).not.toContain("can't hold");
  });

  it("creates only the functions that are used", () => {
    const plain = defineQuest("walk", {
      title: "Walk",
      first: "go",
      stages: { go: { goal: "Go", next: "done" } },
      reward,
    });
    expect(sk(plain)).not.toMatch(/function quest_walk_(progress|entered|stage)/);
  });

  it("points at the line that called defineQuest", () => {
    const { definitions } = simple();
    expect(definitions.length).toBeGreaterThan(0);
    for (const { loc } of definitions) expect(loc?.file).toContain("quest.test.ts");
  });
});

describe("defineQuest: mistakes the types stop", () => {
  // Each of these also fails at run time, for stages the types cannot see.
  const p = asPlayer(attacker());

  it("rejects a stage that does not exist", () => {
    // @ts-expect-error -- "gahter" is not a stage
    expect(() => simple().advance(p, "gahter")).toThrow('"gahter" is not a stage');
    // @ts-expect-error -- "done" is where the quest ends, not a stage to leave
    expect(() => simple().advance(p, "done")).toThrow('"done" is not a stage');
    // @ts-expect-error -- "finished" is not a stage; the end is called "done"
    expect(() => simple().is(p, "finished")).toThrow('"finished" is not a stage');
    simple().is(p, "done");
  });

  it("rejects byStage without a value for every stage", () => {
    const all = { notStarted: 1, gather: 2, report: 3, done: 4 };
    expect(simple().byStage(p, all)).toEqual([
      [simple().notStarted(p), 1],
      [simple().is(p, "gather"), 2],
      [simple().is(p, "report"), 3],
      [simple().is(p, "done"), 4],
    ]);
    expect(() =>
      // @ts-expect-error -- "report" is missing
      simple().byStage(p, { notStarted: 1, gather: 2, done: 4 }),
    ).toThrow('byStage has no value for "report"');
    // @ts-expect-error -- "retrun" is not a stage
    expect(() => simple().byStage(p, { ...all, retrun: 5 })).toThrow('"retrun" is not a stage');
  });

  it("knows the nodes of an NPC that byStage opens", () => {
    const npc = (open: NpcOptions<typeof dialog>["open"]) =>
      defineNpc("smith", { at: [0, 64, 0], name: "Smith", open, dialog });
    const dialog = { ask: { say: ["Wood?"] }, thank: { say: ["Thanks!"] } } as const;
    npc((of) =>
      simple().byStage(of, { notStarted: "ask", gather: "ask", report: "thank", done: "thank" }),
    );
    expect(() =>
      npc((of) =>
        // @ts-expect-error -- "thnak" is not in the dialog
        simple().byStage(of, { notStarted: "ask", gather: "ask", report: "thnak", done: "thank" }),
      ),
    ).toThrow('open names "thnak"');
  });

  it("rejects progress in a stage without a count", () => {
    simple().progress(p, "gather");
    // @ts-expect-error -- "report" has no count
    expect(() => simple().progress(p, "report")).toThrow('"report" is not a stage with a count');
  });

  it("names the stages there are when one is misspelled", () => {
    const dir = mkdtempSync(join(tmpdir(), "quest-types-"));
    try {
      const addon = JSON.stringify(resolve("src/addons/quest/index.js"));
      const quest = (first: string, stage: string): string =>
        `defineQuest("a", { title: "A", first: "${first}", reward: () => [], stages: {\n` +
        `hunt: ${stage}, report: { goal: "B", next: "done" } } });`;
      const source = [
        `import { defineQuest } from ${addon};`,
        quest("hunt", '{ goal: "A", next: "reprot" }'),
        quest("hunt", '{ goal: "A", cuont: 3, next: "report" }'),
        quest("hnut", '{ goal: "A", next: "report" }'),
      ];
      writeFileSync(join(dir, "a.ts"), source.join("\n"));
      const compilerOptions = { typeRoots: [resolve("node_modules/@types")] };
      const options = { extends: resolve("tsconfig.json"), include: ["a.ts"], compilerOptions };
      writeFileSync(join(dir, "tsconfig.json"), JSON.stringify(options));
      const tsc = [typescriptBinPath(dir), "-p", dir, "--noEmit", "--pretty", "false"];
      const { stdout } = spawnSync(process.execPath, tsc, { encoding: "utf8" });
      const errors = stdout.split("\n").filter((line) => /a\.ts\(/.test(line));
      expect(errors).toEqual([
        expect.stringMatching(/a\.ts\(3,.*"done" \| "hunt" \| "report".*Did you mean '"report"'/),
        expect.stringMatching(/a\.ts\(5,.*'cuont' does not exist.*Did you mean to write 'count'/),
        expect.stringMatching(/a\.ts\(6,.*"hnut".*"hunt" \| "report"/),
      ]);
    } finally {
      rmSync(dir, { recursive: true });
    }
  }, 60_000);

  it("rejects a misspelled next, first or renamed", () => {
    const stages = { go: { goal: "Go", next: "done" } } as const;
    expect(() =>
      defineQuest("errand", {
        title: "Errand",
        first: "go",
        stages: {
          // @ts-expect-error -- "retrun" is not a stage
          go: { goal: "Go", next: "retrun" },
          return: { goal: "Return", next: "done" },
        },
        reward,
      }),
    ).toThrow('the stage "go" names "retrun", which is not a stage');
    expect(() =>
      // @ts-expect-error -- "og" is not a stage
      defineQuest("errand", { title: "Errand", first: "og", stages, reward }),
    ).toThrow('first names "og", which is not a stage');
    expect(() =>
      defineQuest("errand", {
        title: "Errand",
        first: "go",
        stages,
        reward,
        // @ts-expect-error -- "og" is not a stage
        renamed: { walk: "og" },
      }),
    ).toThrow('renamed names "og", which is not a stage');
  });
});

describe("defineQuest: mistakes found when the script is built", () => {
  const build = (
    stages: Record<string, { goal: string; count?: number; next: string }>,
    first = "a",
    renamed: Record<string, string> = {},
  ) => defineQuest("errand", { title: "Errand", first, stages, reward, renamed });

  it("rejects stages that never end or are never reached", () => {
    expect(() => build({ a: { goal: "A", next: "b" }, b: { goal: "B", next: "a" } })).toThrow(
      'the stages lead back to "a" and never to "done"',
    );
    expect(() => build({ a: { goal: "A", next: "done" }, b: { goal: "B", next: "done" } })).toThrow(
      'no stage leads to "b"',
    );
  });

  it("rejects names and counts that cannot be saved", () => {
    expect(() => build({ A: { goal: "A", next: "done" } }, "A")).toThrow('invalid stage name "A"');
    expect(() => build({ done: { goal: "A", next: "done" } }, "done")).toThrow(
      'invalid stage name "done"',
    );
    for (const count of [0, -1, 1.5, Number.NaN]) {
      expect(() => build({ a: { goal: "A", count, next: "done" } })).toThrow(RangeError);
    }
    expect(() =>
      defineQuest("Bad-Id", {
        title: "",
        first: "a",
        stages: { a: { goal: "", next: "done" } },
        reward,
      }),
    ).toThrow('invalid quest id "Bad-Id"');
    expect(() => simple().progress(asPlayer(attacker()), "gather", 0)).toThrow(RangeError);
  });

  it("rejects an old name that is still a stage", () => {
    expect(() =>
      build({ a: { goal: "A", next: "b" }, b: { goal: "B", next: "done" } }, "a", { b: "a" }),
    ).toThrow('renamed: "b" must be a name that is no longer a stage');
  });

  it("rejects an item the reward has yet to make", () => {
    const sword = localVar("sword");
    expect(() =>
      simple({ reward: (p) => [set(sword, item("diamond sword")), giveItem(p, asItem(sword))] }),
    ).toThrow("cannot come from a variable the reward sets");
    const prize = variable("prize");
    expect(() =>
      simple({ reward: (p) => [set(prize, item("diamond")), giveItem(p, asItem(prize))] }),
    ).toThrow("cannot come from a variable the reward sets");
    simple({ reward: (p) => [giveItem(p, asItem(prize)), set(prize, item("dirt"))] });
    // Reading it, or changing another one, is fine.
    simple({ reward: (p) => [send(p, fmt(prize)), giveItem(p, asItem(prize))] });
    simple({ reward: (p) => [set(variable("other"), prize), giveItem(p, asItem(prize))] });
  });

  // Which statements change a variable follows from their types: see
  // CHANGES in src/callbacks.ts, which does not compile without one.
  it("knows every way to change the variable of an item", () => {
    const prize = variable("prize");
    const [data, words] = [variable("data"), variable("words")];
    const store = defineExtension({
      namespace: "questtest",
      version: "1.0.0",
      statements: { load: { args: { from: "any", into: "variable?" } } },
    });
    const changes: Stmt[] = [
      replaceAllIn(prize, str("a"), str("b")),
      setItemName(prize, str("x")),
      dbExecute(data, str("select 1"), prize),
      store.load({ from: words, into: prize }),
      when(isSet(words), deleteVar(prize)),
    ];
    for (const change of changes) {
      expect(() => simple({ reward: (p) => [change, giveItem(p, asItem(prize))] })).toThrow(
        "cannot come from a variable the reward sets",
      );
    }
    simple({ reward: (p) => [store.load({ from: prize }), giveItem(p, asItem(prize))] });
  });

  it("rejects what is no item", () => {
    const wrong =
      (given: ItemExpr): (() => unknown) =>
      () =>
        simple({ reward: (p) => [giveItem(p, given)] });
    expect(wrong(item("air"))).toThrow("an item of the reward cannot be air");
    expect(wrong(withName(item("minecraft:air"), str("x")))).toThrow("cannot be air");
    expect(wrong(withAmount(item("dirt"), 0))).toThrow(
      "must be a whole number of at least 1, not 0",
    );
    expect(wrong(withName(withAmount(item("dirt"), 1.5), str("x")))).toThrow("not 1.5");
    expect(wrong(asItem(str("dirt")))).toThrow('is not an item but "dirt"');
    expect(() => simple({ reward: (p) => [give(p, "dirt", -1)] })).toThrow("not -1");
    simple({ reward: (p) => [giveItem(p, withName(item("diamond sword"), fmt("Of ", p)))] });
  });

  it("rejects player() in a callback, where there is no event", () => {
    expect(() => simple({ reward: () => [give(player(), "dirt", 1)] })).toThrow(
      'quest "errand": reward must use the player it is given, not player()',
    );
    expect(() => simple({ reward: () => [send(eventPlayer(), "x")] })).toThrow("not eventPlayer()");
  });
});

describe("defineQuest: use", () => {
  it("asks for a stage in one comparison, also when it was renamed", () => {
    const wait = (quest: { is: typeof trial.is }): string =>
      emit(script(onJoin([whileLoop(quest.is(player(), "report"), [send(player(), "x")])])));
    expect(wait(trial)).toContain('while quest_smith_trial_stage(player) is "report":');
    expect(
      emit(script(onJoin([when(simple().is(player(), "report"), send(player(), "x"))]))),
    ).toContain('if {quest_errand::%uuid of player%} is "report":');
  });
});
