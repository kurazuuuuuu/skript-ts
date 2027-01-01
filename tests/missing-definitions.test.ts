import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { findMissingDefinitions, formatMissingDefinition } from "../src/cli/missing-definitions.js";
import { buildProject } from "../src/cli/project.js";
import {
  actor,
  call,
  callStmt,
  command,
  defineActor,
  defineBoss,
  defineFunction,
  defineQuest,
  isSet,
  player,
  script,
  send,
  str,
  summonActor,
  variable,
  when,
} from "../src/index.js";
import type { Script, Stmt, TopLevel } from "../src/index.js";

const quest = defineQuest("errand", {
  title: "Errand",
  first: "go",
  stages: { go: { goal: "Go", next: "done" } },
  reward: (p) => [send(p, "done")],
});
const boss = defineBoss("golem", {
  type: "iron golem",
  name: "Golem",
  health: 100,
  arena: { center: [0, 64, 0], radius: 16 },
  phases: { calm: { below: 1 } },
  defeated: (p) => [quest.advance(p, "go")],
});

const run = (...body: Stmt[]): TopLevel => command("go", null, body);
/** The missing names of a project with these scripts, in files a.ts, b.ts, ... */
const missing = (...scripts: Script[]): string[] =>
  findMissingDefinitions(scripts.map((prog, i) => ({ relSource: `${"abc"[i]}.ts`, prog }))).map(
    ({ relSource, what, name }) => `${relSource}: ${what} ${name}`,
  );

describe("findMissingDefinitions", () => {
  it("finds a quest and a boss whose definitions are in no script", () => {
    expect(missing(script(run(quest.start(player()), boss.summon())))).toEqual([
      "a.ts: function quest_errand_start",
      "a.ts: actor golem",
    ]);
    expect(missing(script(...boss.definitions))).toEqual(["a.ts: function quest_errand_advance"]);
  });

  it("looks into every script of the project", () => {
    const use = script(run(quest.start(player()), boss.summon()));
    const definitions = script(...quest.definitions, ...boss.definitions);
    expect(missing(use, definitions)).toEqual([]);
    expect(missing(definitions, use)).toEqual([]);
  });

  it("finds calls in expressions, and tells upper from lower case", () => {
    const body = run(send(player(), call("Total")), callStmt("total"), callStmt("total"));
    expect(missing(script(body))).toEqual(["a.ts: function Total", "a.ts: function total"]);
    expect(missing(script(body, defineFunction("total", [], null, [])))).toEqual([
      "a.ts: function Total",
    ]);
  });

  it("leaves ids alone that are worked out at run time", () => {
    const body = run(summonActor(variable("id") as never), when(isSet(actor("guide"))));
    expect(missing(script(body))).toEqual(["a.ts: actor guide"]);
    expect(missing(script(body, defineActor("guide", { at: [0, 64, 0] })))).toEqual([]);
  });

  it("is part of the build, which relates the scripts to each other", async () => {
    const dir = mkdtempSync(join(tmpdir(), "missing-definitions-"));
    try {
      const api = JSON.stringify(pathToFileURL(resolve("src/index.ts")).href);
      const write = (name: string, body: string): void =>
        writeFileSync(
          join(dir, name),
          `import { callStmt, defineFunction, onLoad, script } from ${api};\nexport default script(${body});\n`,
        );
      write("use.ts", 'onLoad([callStmt("here"), callStmt("nowhere")])');
      write("define.ts", 'defineFunction("here", [], null, [])');
      const { warnings } = await buildProject({
        rootDir: dir,
        srcDir: dir,
        outDir: join(dir, "out"),
        ignore: [],
      });
      expect(warnings).toEqual([
        expect.stringMatching(/^use\.ts:2:\d+: warning: .* the function "nowhere"/),
      ]);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it("points at the statement", () => {
    const [found] = findMissingDefinitions([
      { relSource: "a.ts", prog: script(run(send(player(), call("total", str("x"))))) },
    ]);
    expect(found?.loc?.file).toContain("missing-definitions.test.ts");
    expect(formatMissingDefinition(found!)).toMatch(
      /missing-definitions\.test\.ts:\d+:\d+: warning: no script of this project defines the function "total"/,
    );
  });
});
