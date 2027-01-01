import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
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
  defineFunction,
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
import { defineBoss } from "../src/addons/boss/index.js";
import { defineQuest } from "../src/addons/quest/index.js";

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

/** The warnings of a build of these files. */
async function warningsOf(files: Record<string, string>): Promise<string[]> {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "missing-definitions-")));
  try {
    const from = (file: string): string => JSON.stringify(pathToFileURL(resolve(file)).href);
    const imports =
      `import { callStmt, defineFunction, onLoad, script } from ${from("src/index.ts")}; ` +
      `import { defineNpc } from ${from("src/addons/npc/index.ts")};`;
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, name)), { recursive: true });
      writeFileSync(join(dir, name), `${imports}\n${text}\n`);
    }
    const build = { rootDir: dir, srcDir: dir, outDir: join(dir, "out"), ignore: [] };
    return (await buildProject(build)).warnings;
  } finally {
    rmSync(dir, { recursive: true });
  }
}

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
    const warnings = await warningsOf({
      "use.ts": 'export default script(onLoad([callStmt("here"), callStmt("nowhere")]));',
      "define.ts": 'export default script(defineFunction("here", [], null, []));',
    });
    expect(warnings).toEqual([
      expect.stringMatching(/^use\.ts:2:\d+: warning: .* the function "nowhere"/),
    ]);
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

describe("an NPC whose definitions are in no script", () => {
  const npc = (id: string): string =>
    `defineNpc("${id}", { at: [0, 64, 0], name: "Guide", open: () => ["a"], dialog: { a: { say: ["Hi"] } } })`;

  it("is a warning of the build, at the place where it is made", async () => {
    const warnings = await warningsOf({
      "npcs.ts": `export const guide = ${npc("guide")};\nexport const guard = ${npc("guard")};`,
      "town.ts": 'import { guard } from "./npcs.ts";\nexport default script(...guard.definitions);',
    });
    expect(warnings).toEqual([
      expect.stringMatching(/^npcs\.ts:2:\d+: warning: the NPC "guide" is in no script/),
    ]);
  });

  it("is none when another NPC of that id is in one", async () => {
    const town = `const [day] = [${npc("guide")}, ${npc("guide")}];`;
    expect(
      await warningsOf({ "town.ts": `${town}\nexport default script(...day.definitions);` }),
    ).toEqual([]);
  });

  it("is none for an NPC that a package offers", async () => {
    expect(
      await warningsOf({
        "node_modules/npcs/index.ts": `export const guide = ${npc("guide")};`,
        "town.ts": 'import "./node_modules/npcs/index.ts";\nexport default script();',
      }),
    ).toEqual([]);
  });
});
