import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildProject } from "../src/cli/project.js";
import {
  changedKinds,
  chosenSuites,
  effectOfPath,
  type EngineSources,
  featuresOf,
  LOAD_ONLY,
  type Mode,
  MODES,
  ModePlan,
  needsComparison,
  MODULE_FEATURES,
  planDependencies,
  planEmitted,
  planJava,
  REWRITTEN_KINDS,
  sameJava,
  SMOKE_SUITES,
  suitesOfSample,
} from "../.github/scripts/verify-affected.js";
import {
  libraryFiles,
  libraryParts,
  misspelledSamples,
  partsUsed,
  Suites,
} from "../.github/scripts/verify-suites.js";

const root = join(import.meta.dirname, "..");
const behaviorDir = join(root, "examples/behavior");
const engineDir = join(root, "engine/src/main/java/net/krz/skriptts");
const files = new Map(
  readdirSync(behaviorDir).map((name) => [name, readFileSync(join(behaviorDir, name), "utf8")]),
);
const samples = new Set(
  readdirSync(join(root, "examples"))
    .filter((name) => name.endsWith(".ts"))
    .map((name) => basename(name, ".ts")),
);
const suites = new Suites(files, samples);
const library = readFileSync(join(root, "src/behavior.ts"), "utf8");
/** A few made-up suites, for tests that a new suite in examples/behavior must not break. */
const few = (added: Record<string, string> = {}): Suites =>
  new Suites(
    new Map(
      Object.entries({
        "kit.behavior.ts": "",
        "events3.behavior.ts": "",
        "fishing.behavior.ts": "// samples: events3\n",
        "tool.behavior.ts": "// samples: none\n",
        ...added,
      }),
    ),
    new Set(["bank", "events3", "kit", "spawn"]),
  );
/** The suites of this repository with files added or replaced. */
const suitesWith = (added: Record<string, string>): Suites =>
  new Suites(new Map([...files, ...Object.entries(added)]), samples);
const engine: EngineSources = new Map(
  readdirSync(engineDir)
    .filter((name) => name.endsWith(".java"))
    .map((name) => [basename(name, ".java"), readFileSync(join(engineDir, name), "utf8")]),
);
const javaSource = (name: string): string => engine.get(name) as string;
/** The engine's classes with some of them replaced (null: removed). */
const engineWith = (classes: Record<string, string | null>): EngineSources => {
  const sources = new Map(engine);
  for (const [name, source] of Object.entries(classes)) {
    if (source === null) sources.delete(name);
    else sources.set(name, source);
  }
  return sources;
};
const plansFor = () => ({ skript: new ModePlan(), engine: new ModePlan() });

// The features of the real samples, as verify-plan.ts reads them.
const programs = new Map<string, Set<string>>();
let outDir = "";
beforeAll(async () => {
  outDir = mkdtempSync(join(tmpdir(), "verify-affected-"));
  await buildProject({
    rootDir: root,
    srcDir: join(root, "examples"),
    outDir,
    ignore: ["to-sk-files.ts"],
  });
  for (const file of readdirSync(outDir).filter((name) => name.endsWith(".ir.json"))) {
    const ir: unknown = JSON.parse(readFileSync(join(outDir, file), "utf8"));
    programs.set(basename(file, ".ir.json"), featuresOf(ir));
  }
});
afterAll(() => rmSync(outDir, { recursive: true, force: true }));

describe("samples and suites", () => {
  it("knows the suites of every sample", () => {
    const unknown = [...programs.keys()].filter((name) => suitesOfSample(name, suites) === null);
    expect(unknown, "add a suite, or an entry to LOAD_ONLY").toEqual([]);
    expect(LOAD_ONLY.filter((name) => !programs.has(name))).toEqual([]);
  });

  it("knows the samples of every suite", () => {
    expect(suites.undeclared(), 'add a line "// samples: <names>" to the suite').toEqual([]);
    const named = [...files].flatMap(([file, source]) =>
      (/^\/\/ samples: (.+)$/m.exec(source)?.[1] ?? "none")
        .split(", ")
        .map((sample) => [file, sample] as const),
    );
    expect(named.filter(([, sample]) => sample !== "none" && !samples.has(sample))).toEqual([]);
  });

  it("has no line that names samples in another way", () => {
    const odd = [...files].filter(([, source]) => misspelledSamples(source)).map(([file]) => file);
    expect(odd, 'write one line "// samples: a, b"').toEqual([]);
  });

  it("finds the suites of a sample, whatever they are called", () => {
    expect(few().ofSample("events3")).toEqual(["events3", "fishing"]);
    expect(few().ofSample("kit")).toEqual(["kit"]);
    expect(few().ofSample("tool")).toEqual([]);
    expect(few({ "more.behavior.ts": "// samples: kit, bank\n" }).ofSample("kit")).toEqual([
      "kit",
      "more",
    ]);
  });

  it("runs a suite that names no sample for every sample", () => {
    for (const source of ["", "// samples: kti\n", "// samples: bank, kti\n"]) {
      const more = few({ "another.behavior.ts": source });
      expect(more.undeclared()).toEqual(["another"]);
      expect(suitesOfSample("kit", more)).toEqual(["another", "kit"]);
      expect(suitesOfSample("spawn", more)).toEqual(["another"]);
      // It does not stand in for the suite that a sample lacks.
      expect(suitesOfSample("brandnew", more)).toBeNull();
    }
  });

  it.each([
    "// Samples: bank",
    "// sample: bank",
    "// samples : bank",
    "//samples: bank",
    "  // samples: bank",
    "// samples:",
    "// samples: bank kit",
    "/* samples: bank */",
    "// samples: bank\n// samples: events3",
    "// samples: bank\n\n// sample: events3",
  ])("does not ignore a line that it cannot read: %j", (line) => {
    expect(misspelledSamples(`${line}\n`)).toBe(true);
    // Not even in a suite that has a sample of its name.
    const more = few({ "kit.behavior.ts": `${line}\n` });
    expect(more.undeclared()).toEqual(["kit"]);
    expect(more.ofSample("bank")).toEqual(["kit"]);
    expect(more.ofSample("events3")).toContain("kit");
  });

  it("runs a suite for a change to what it imports", () => {
    // The library itself is judged by its output, the bot library by
    // what covers it, and how the CLI runs a server by SMOKE_SUITES.
    const general = ["src/index.ts", "src/behavior.ts", "src/cli/server.ts"];
    const missed: string[] = [];
    for (const [file, source] of files) {
      for (const [, path] of source.matchAll(/["'`](\.\.?\/[^"'`\s]+)["'`]/g)) {
        const target = join("examples/behavior", path as string).replaceAll("\\", "/");
        const imported = target.replace(/(\.[cm]?[jt]s)?$/, ".ts");
        // A path in a test, such as "../escape.txt".
        if (!existsSync(join(root, imported))) continue;
        const users = suites.importing(imported);
        if (file.endsWith(".behavior.ts")) expect(users).toContain(basename(file, ".behavior.ts"));
        if (general.includes(imported)) continue;
        const effect = effectOfPath(imported);
        if (effect.kind === "all") continue;
        const runs =
          effect.kind === "suites"
            ? chosenSuites(imported, effect.suites, "engine", suites, library)
            : [];
        for (const name of users) {
          if (runs !== null && !runs.includes(name)) missed.push(`${name}: ${imported}`);
        }
      }
    }
    expect(missed, "add a rule to PATH_RULES").toEqual([]);
  });

  /** The suites for a change to a file in examples/behavior. */
  const forFile = (file: string, index: Suites): readonly string[] | null =>
    chosenSuites(`examples/behavior/${file}`, "file", "engine", index, library);

  it("follows helpers that import helpers, and runs everything for an unused one", () => {
    const more = few({
      "deep.ts": "export const deep = 1;",
      "shallow.ts": 'export { deep } from "./deep.js";',
      "one.behavior.ts": 'import {\n  deep,\n} from "./shallow.js";',
      "two.behavior.ts": 'const { deep } = await import("./deep.js");',
      "three.behavior.ts": "",
    });
    expect(forFile("deep.ts", more)).toEqual(["one", "two"]);
    expect(forFile("shallow.ts", more)).toEqual(["one"]);
    expect(forFile("unused.ts", more)).toBeNull();
  });

  it.each([
    'import { x } from "./deep";',
    "import { x } from './deep.ts';",
    "const { x } = await import(`./deep.js`);",
    'const { x } = await import(\n  "./deep.js"\n);',
    'export * from "../behavior/deep.js";',
    'readFileSync(join(import.meta.dirname, "deep.ts"));',
  ])("finds the helper in %j", (code) => {
    const more = few({ "deep.ts": "", "other.ts": "", "one.behavior.ts": code });
    expect(forFile("deep.ts", more)).toEqual(["one"]);
  });

  it.each([
    "await import(name);",
    "await import(`./${name}.js`);",
    'await import("./" + name);',
    "await import(/* @vite-ignore */ name);",
    "createRequire(import.meta.url)(name);",
    'import { x } from "./missing.js";',
    'import { x } from ".";',
    'import { x } from "./folder/deep.js";',
  ])("runs a suite for every helper when it has %j", (code) => {
    const added = { "deep.ts": "", "two.behavior.ts": 'import "./deep.js";' };
    expect(forFile("deep.ts", few({ ...added, "one.behavior.ts": code }))).toEqual(["one", "two"]);
    // Also when a helper of it has that.
    const through = { "tool.ts": code, "one.behavior.ts": 'import "./tool.js";' };
    expect(forFile("deep.ts", few({ ...added, ...through }))).toEqual(["one", "two"]);
  });

  it("still finds the suites of the actors when one imports the helper in another way", () => {
    const file = "actorsrestart.behavior.ts";
    const source = files.get(file) as string;
    const before = forFile("actorserver.ts", suites);
    expect(before).toContain("actorsrestart");
    for (const [from, to] of [
      ['"./actorserver.js"', '"./actorserver"'],
      [
        /import (\{[^}]*\}) from "\.\/actorserver\.js"/,
        "const $1 = await import(`./actorserver.js`)",
      ],
      [/import (\{[^}]*\}) from "\.\/actorserver\.js"/, "const $1 = await import(helper)"],
    ] as const) {
      const changed = source.replace(from, to);
      expect(changed).not.toBe(source);
      expect(forFile("actorserver.ts", suitesWith({ [file]: changed }))).toEqual(before);
    }
  });

  it("runs a changed suite, and those that import it", () => {
    const more = few({ "one.behavior.ts": 'import { x } from "./kit.behavior.js";' });
    expect(forFile("kit.behavior.ts", more)).toEqual(["kit", "one"]);
    expect(forFile("one.behavior.ts", more)).toEqual(["one"]);
    // One that was removed.
    expect(forFile("gone.behavior.ts", more)).toEqual([]);
  });

  it("finds the suites that look into the pack or the credentials", () => {
    const credentials = (mode: Mode) => chosenSuites("x", "credentials", mode, suites, library);
    expect(credentials("engine")).toEqual(["cfjournal", "cloudflare", "packdist"]);
    expect(credentials("skript")).toEqual([]);
    // For the pack, see planEmitted.
  });

  it("lists only suites that exist", () => {
    expect(SMOKE_SUITES.filter((name) => !suites.names().includes(name))).toEqual([]);
  });
});

describe("the bot library", () => {
  const parts = libraryParts(library);
  /** What these suites use, themselves and in the helpers they import. */
  const usedBy = (names: readonly string[]): string[] => {
    const used = names.flatMap((name) => {
      const own = files.get(`${name}.behavior.ts`) as string;
      const helpers = [...own.matchAll(/from "\.\/(\w[\w-]*)\.js"/g)].map((m) => `${m[1]}.ts`);
      return [own, ...helpers.map((file) => files.get(file) as string)].flatMap((text) => [
        ...partsUsed(parts, text.replace(/(^|\s)\/\/.*/gm, "")),
      ]);
    });
    return [...new Set(used)].sort();
  };
  const engineOnly = (name: string): boolean =>
    /^ {2}if \(t\.mode !== "engine"\) return;/m.test(files.get(`${name}.behavior.ts`) as string);

  it("is read with its methods and the parts of what they return", () => {
    const names = parts.map((part) => part.join("."));
    for (const name of [
      ...["waitForMessage", "position.x", "windowSlotItem.lore", "cursorItem.lore"],
      ...["waitNew.msg", "clickChat.action", "javaPath", "waitUntil", "entityCount"],
    ]) {
      expect(names).toContain(name);
    }
    expect(usedBy(suites.names())).toEqual(
      expect.arrayContaining(["windowSlotItem.lore", "javaPath"]),
    );
    expect(() => libraryParts("export interface BehaviorBot {\n  a: string;\n}\n")).toThrow(
      /BehaviorContext/,
    );
  });

  it("is covered in each mode as far as suites use it", () => {
    const all = suites.names();
    expect(usedBy(suites.ofLibrary(library, "engine"))).toEqual(usedBy(all));
    const inSkript = suites.ofLibrary(library, "skript");
    expect(inSkript.filter(engineOnly)).toEqual([]);
    expect(usedBy(inSkript)).toEqual(usedBy(all.filter((name) => !engineOnly(name))));
  });

  it("runs the suites about the library itself, and any that alone uses a part", () => {
    expect(suites.ofLibrary(library, "skript")).toContain("bottools");
    // The first use of a part, in a new suite or in a helper of one.
    const withNew = library.replace("export interface BehaviorBot {\n", "$&  brandNew(): void;\n");
    expect(libraryParts(withNew)).toContainEqual(["brandNew"]);
    const call = "bot.brandNew();";
    const added = (extra: Record<string, string>, mode: Mode): string[] =>
      suitesWith(extra).ofLibrary(withNew, mode);
    expect(added({ "another.behavior.ts": call }, "skript")).toContain("another");
    expect(added({ "another.behavior.ts": `// ${call}` }, "skript")).not.toContain("another");
    const shared = { "tool.ts": call, "another.behavior.ts": 'import "./tool.js";' };
    expect(added(shared, "skript")).toContain("another");
    // Written in another way, which might be something else.
    for (const code of [
      `const { brandNew } = bot;`,
      `const {\n  sync,\n  brandNew: other,\n} = bot;`,
      `bot["brandNew"]();`,
      `bot?.brandNew?.();`,
      `if (t.mode === "skript") ${call}`,
      "bot[name]();",
    ]) {
      expect(added({ "another.behavior.ts": code }, "skript"), code).toContain("another");
    }
  });

  it("skips a suite in Skript mode only if it leaves before it does anything", () => {
    const leave = '  if (t.mode !== "engine") return;\n';
    const call = `  await t.bot("Bot").${parts[0]?.[0]}();\n`;
    const start = "export default defineBehavior(async (t) => {\n";
    const modes = (source: string): string[] =>
      MODES.filter(
        (mode) => few({ "another.behavior.ts": source }).using(/t\.bot/, mode).length > 0,
      );
    expect(modes(`${start}${leave}${call}});\n`)).toEqual(["engine"]);
    expect(modes(`${start}  // No Skript here.\n${leave}${call}});\n`)).toEqual(["engine"]);
    expect(modes(`${start}${call}${leave}});\n`)).toEqual(MODES);
    const helper = `async function check(t) {\n${leave}}\n`;
    expect(modes(`${helper}${start}${call}});\n`)).toEqual(MODES);
    expect(modes(`${start}${call}});\n${helper}`)).toEqual(MODES);
  });

  /** The library with a change to what it declares. */
  const libraryWith = (from: string | RegExp, to: string): string => {
    const changed = library.replace(from, to);
    expect(changed).not.toBe(library);
    return changed;
  };
  const START = "export interface BehaviorBot {";

  it("reads a member in any form that it knows", () => {
    for (const member of [
      "zap(): void;",
      "zap?(): void;",
      "zap?: () => void;",
      "readonly zap: string;",
      "zap<T extends (a: string) => void>(use: T): Promise<T>;",
      "zap(\n    a: { b: string; c: string[] },\n    d?: () => void,\n  ): void;",
    ]) {
      const names = libraryParts(libraryWith(START, `${START}\n  ${member}\n`)).map((part) =>
        part.join("."),
      );
      expect(names, member).toEqual(["zap", ...parts.map((part) => part.join("."))]);
    }
  });

  it.each([
    ["a part in another interface", START, "export interface BehaviorBot extends DisplayReader {"],
    ["a getter", START, `${START}\n  get zap(): string;`],
    ["a computed name", START, `${START}\n  [zap]: string;`],
    ["a call signature", START, `${START}\n  (): void;`],
    ["another type", START, "export type BehaviorBot = Reader & {"],
    ["a second declaration", START, `export interface BehaviorBot {\n  zap(): void;\n}\n${START}`],
    ["an unknown type", START, `${START}\n  zap(): Elsewhere;`],
    ["no such interface", START, "export interface Bot {"],
  ])("gives up on %s, so that every suite runs", (_, from, to) => {
    const changed = libraryWith(from, to);
    expect(() => libraryParts(changed)).toThrow();
    // verify-plan.ts runs everything for an error.
    expect(() => suites.ofLibrary(changed, "engine")).toThrow();
  });
});

describe("effectOfPath", () => {
  it.each([
    ["docs/reference.md", "none"],
    ["README.md", "none"],
    ["tests/fixtures/kit.sk", "none"],
    ["tools/ai-review/src/cli.ts", "none"],
    [".github/workflows/ci.yml", "none"],
    ["docs/libraries.ja.md", "none"],
    ["src/audio-api.ts", "emit"],
    ["engine/tests/VariablesSaveTest.java", "none"],
    ["src/emit.ts", "emit"],
    ["src/cli/watch.ts", "emit"],
    ["src/cli/type-names.ts", "emit"],
    ["examples/kit.ts", "emit"],
    ["examples/art/coin.png", "emit"],
    ["resourcepack-registry.json", "emit"],
    ["pnpm-lock.yaml", "dependencies"],
  ])("%s: %s", (path, kind) => {
    expect(effectOfPath(path).kind).toBe(kind);
  });

  it("runs a changed suite in both modes", () => {
    expect(effectOfPath("examples/behavior/kit.behavior.ts")).toEqual({
      kind: "suites",
      suites: "file",
      modes: MODES,
    });
  });

  it("knows the files that the bot library is split into", () => {
    const split: Record<string, string> = {
      "src/behavior.ts": 'import "mineflayer";\nexport * from "./behavior-bot.js";',
      "src/behavior-bot.ts": 'import { read } from "./bots/index.js";',
      "src/bots/index.ts": 'export { server } from "../cli/server.js";',
      "src/cli/server.ts": "",
    };
    const ofLibrary = (sources: Record<string, string>) =>
      libraryFiles((path) => sources[path] ?? null);
    const found = ofLibrary({ ...split, "src/cli/server.ts": "export {};" });
    expect([...found].sort()).toEqual(Object.keys(split).sort());
    const effect = { kind: "suites", suites: "library", modes: MODES };
    expect(effectOfPath("src/behavior.ts", found)).toEqual(effect);
    for (const part of ["src/behavior-bot.ts", "src/bots/index.ts"]) {
      expect(effectOfPath(part, found)).toEqual({ ...effect, emit: true });
    }
    // It serves the CLI as well: no rule for both.
    expect(effectOfPath("src/cli/server.ts", found)).toEqual({ kind: "all", modes: MODES });
    expect(effectOfPath("src/emit.ts", found)).toEqual({ kind: "emit" });
    // What cannot be followed is no reason to leave anything out.
    for (const code of ["await import(name);", 'export * from "./gone.js";']) {
      expect(() => ofLibrary({ "src/behavior.ts": code }), code).toThrow();
    }
    expect(() => ofLibrary({})).toThrow();
  });

  it("can follow the bot library of this repository", () => {
    const read = (path: string): string | null => {
      try {
        return readFileSync(join(root, path), "utf8");
      } catch {
        return null;
      }
    };
    expect([...libraryFiles(read)]).toContain("src/behavior.ts");
  });

  it("compares the output for every file of the CLI, on top of the suites", () => {
    // Every suite runs in this one's world, so it runs them all.
    const world = "src/cli/test-world.ts";
    expect(effectOfPath(world)).toEqual({ kind: "all", modes: MODES });
    const files = readdirSync(join(root, "src/cli"))
      .map((name) => `src/cli/${name}`)
      .filter((file) => file !== world);
    for (const file of ["src/cli.ts", "bin/skript-ts.mjs", "src/cli/new.ts", ...files]) {
      expect(needsComparison(effectOfPath(file)), file).toBe(true);
    }
    for (const file of [
      "src/cli.ts",
      "src/cli/project.ts",
      "src/cli/server.ts",
      "src/cli/new.ts",
    ]) {
      expect(effectOfPath(file)).toMatchObject({ suites: SMOKE_SUITES, modes: MODES });
    }
  });

  it("starts a few suites when the jobs are planned or divided in another way", () => {
    for (const name of ["verify-plan.ts", "verify-split.ts", "verify-times.sh"]) {
      const effect = { suites: SMOKE_SUITES, modes: MODES };
      expect(effectOfPath(`.github/scripts/${name}`)).toMatchObject(effect);
    }
    expect(effectOfPath(".github/workflows/verify.yml")).toMatchObject({ suites: SMOKE_SUITES });
  });

  it("runs a set of suites for the bot library", () => {
    expect(effectOfPath("src/behavior.ts")).toMatchObject({ suites: "library", modes: MODES });
  });

  it("runs everything for the server and for unknown paths", () => {
    for (const path of [
      ".github/scripts/verify-sandbox.sh",
      "something/new.txt",
      "new.config.js",
    ]) {
      expect(effectOfPath(path)).toEqual({ kind: "all", modes: MODES });
    }
    for (const path of ["engine/build.sh", "engine/src/main/resources/plugin.yml"]) {
      expect(effectOfPath(path)).toEqual({ kind: "all", modes: ["engine"] });
    }
  });
});

describe("planEmitted", () => {
  const plan = (file: string, index = few()): (string | null)[] => {
    const plans = plansFor();
    planEmitted(file, index, plans);
    return [plans.skript.value(), plans.engine.value()];
  };

  it("runs the sample's suites in the mode that reads the file", () => {
    expect(plan("kit.sk")).toEqual(["kit", null]);
    expect(plan("kit.ir.json")).toEqual([null, "kit"]);
    expect(plan("events3.sk")).toEqual(["events3,fishing", null]);
  });

  it("only checks that a sample without suites loads", () => {
    expect(plan("spawn.sk")).toEqual(["", null]);
  });

  it("ignores what no server reads", () => {
    expect(plan("kit.sk.map.json")).toEqual([null, null]);
    expect(plan("skript-ts.capabilities.json")).toEqual([null, null]);
  });

  it("knows the example pack, and runs everything for other output", () => {
    expect(plan("example.zip", suites)).toEqual(["fontui", "cfjournal,fontui,packdist"]);
    expect(plan("other.zip")).toEqual(["all", "all"]);
    expect(plan("brandnew.sk")).toEqual(["all", "all"]);
  });
});

describe("engine changes", () => {
  const feature = `
    final class DemoFeature extends Feature {
      DemoFeature(Engine engine) {
        super(engine);
      }
      @Override void register(Kinds on) {
        on.statement("send", (stmt, ctx, cont) -> { say("}"); cont.run(); }); // })
        on.statement(List.of("give", "giveItem"), (stmt, ctx, cont) -> {
          switch (kind(stmt)) { case "give" -> a(); default -> b(); }
        });
        on.expression("now", (expr, ctx) -> clock('"'));
        on.expression("sum", (expr, ctx) -> new Sum() { int n() { return 1; } });
        on.condition("isOp", (cond, ctx) -> helper() == 1);
      }
      private int helper() { return 1; }
    }`;
  const ALL = ["give", "giveItem", "isOp", "now", "send", "sum"];
  const FEATURES = "class Features { all() { return { new DemoFeature(engine), }; } }";
  const demo: EngineSources = new Map([
    ["DemoFeature", feature],
    ["Features", FEATURES],
  ]);
  const edited = (from: string, to: string): string[] | null => {
    expect(feature).toContain(from);
    const head = new Map(demo).set("DemoFeature", feature.replace(from, to));
    return changedKinds("DemoFeature", demo, head);
  };

  it("finds the kinds whose handler changed", () => {
    expect(changedKinds("DemoFeature", demo, demo)).toEqual([]);
    expect(edited('say("}")', 'say("{")')).toEqual(["send"]);
    expect(edited("b();", "c();")).toEqual(["give", "giveItem"]);
    expect(edited("return 1; } });", "return 2; } });")).toEqual(["sum"]);
    expect(edited('"give", "giveItem"', '"give"')).toEqual(["giveItem"]);
    expect(edited('on.condition("isOp"', 'on.expression("isOp"')).toEqual(["isOp"]);
    expect(
      edited("on.condition", 'on.condition("later", (cond, ctx) -> true); on.condition'),
    ).toEqual(["later"]);
  });

  it("takes all kinds of the class for a change around the handlers", () => {
    expect(edited("return 1; }\n", "return 2; }\n")).toEqual(ALL);
  });

  it("gives up on a class it cannot take apart", () => {
    expect(edited("super(engine);", "super(engine); hook();")).toBeNull();
    expect(edited("on.condition", "hook(); on.condition")).toBeNull();
    expect(edited('on.condition("isOp"', "on.condition(NAME")).toBeNull();
    expect(edited('on.condition("isOp"', String.raw`on.condition("is\117p"`)).toBeNull();
    expect(edited("register(Kinds on)", "register(Kinds to)")).toBeNull();
    const cut = new Map(demo).set("DemoFeature", feature.slice(0, 500));
    expect(changedKinds("DemoFeature", demo, cut)).toBeNull();
  });

  // This code runs in every program, not only in those with its kinds.
  it("gives up on a feature class that acts when it is created", () => {
    const field = (code: string): string[] | null =>
      edited("private int helper", `${code} private int helper`);
    expect(field("private final Object task = start(engine);")).toBeNull();
    expect(field("private final Object task = new Task() { void run() { a(); } };")).toBeNull();
    expect(field("static final Set<String> NAMES = Set.of(load());")).toBeNull();
    expect(field('@SuppressWarnings("unused") Object task = start();')).toBeNull();
    expect(field("{ hook(); }")).toBeNull();
    expect(field("static { hook(); }")).toBeNull();
    expect(edited("(cond, ctx) -> helper() == 1", "load(engine)")).toBeNull();
    expect(edited("(cond, ctx) -> helper() == 1", "this::check")).toEqual(["isOp"]);
    expect(field("private int count;")).toEqual(ALL);
    expect(field("private static final double STEP = -1.5;")).toEqual(ALL);
    expect(field('static final Set<String> NAMES = Set.of("a;", "b(");')).toEqual(ALL);
    expect(field("private final Map<UUID, List<int[]>> open = new HashMap<>();")).toEqual(ALL);
    expect(field("private static void clear() { x = start(); }")).toEqual(ALL);
  });

  it("gives up on a feature class that is declared in another way", () => {
    for (const declaration of [
      "class DemoFeature extends Feature",
      "public final class DemoFeature extends Feature",
      "@Hooked final class DemoFeature extends Feature",
      "final class DemoFeature extends EventFeature",
      "final class DemoFeature extends Feature implements Runnable",
      "final class DemoFeature extends Feature implements Listener, Runnable",
    ]) {
      expect(
        edited("final class DemoFeature extends Feature", declaration),
        declaration,
      ).toBeNull();
    }
  });

  // The server calls a listener, and the engine what overrides a method of
  // Feature, in every program. Only a handler still belongs to its kind.
  it("gives up on code around the handlers of a class with other ways in", () => {
    const entries = [
      "@EventHandler public void onQuit(PlayerQuitEvent event) { helper(); }",
      "@EventHandler(priority = EventPriority.HIGH) private void onQuit(Event event) { helper(); }",
      "@org.bukkit.event.EventHandler private void onQuit(Event event) { helper(); }",
      "private @EventHandler void onQuit(Event event) { helper(); }",
      "@Override void programEnds() { helper(); }",
      "void programEnds() { helper(); }",
      '@SuppressWarnings("unused") protected <T> void programEnds() { helper(); }',
      "@Override public String toString() { return null; }",
    ];
    for (const entry of entries) {
      const source = feature
        .replace("extends Feature", "extends Feature implements Listener")
        .replace("private int helper", `${entry} private int helper`);
      const open = new Map(demo).set("DemoFeature", source);
      const to = (from: string, code: string): string[] | null => {
        expect(source).toContain(from);
        const head = new Map(open).set("DemoFeature", source.replace(from, code));
        return changedKinds("DemoFeature", open, head);
      };
      expect(to("return 1; }\n", "return 2; }\n"), entry).toBeNull();
      expect(to(entry, ""), entry).toBeNull();
      expect(to("b();", "c();"), entry).toEqual(["give", "giveItem"]);
      expect(changedKinds("DemoFeature", demo, open), entry).toBeNull();
      const unlisted = new Map(open).set("Features", FEATURES.replace(/new .*?,/, ""));
      expect(changedKinds("Features", unlisted, open), entry).toBeNull();
      const helped = new Map(open)
        .set("DemoFeature", source.replace("return 1; }\n", "return Help.one(); }\n"))
        .set("Help", "final class Help { static int one() { return 1; } }");
      const changed = new Map(helped).set("Help", "final class Help {}");
      expect(changedKinds("Help", helped, changed), entry).toBeNull();
    }
  });

  it("gives up on a second class in a file, which others can use unnoticed", () => {
    expect(edited("final class", "class Aside {} final class")).toBeNull();
    const twice = `${javaSource("ChunkTags")} final class Aside {}`;
    expect(changedKinds("ChunkTags", engine, engineWith({ ChunkTags: twice }))).toBeNull();
  });

  it("gives up on a feature class that others use", () => {
    const used = new Map(demo).set("Engine", "class Engine { DemoFeature demo; }");
    expect(changedKinds("DemoFeature", used, demo)).toBeNull();
    expect(changedKinds("DemoFeature", demo, used)).toBeNull();
  });

  it("gives up on a feature class that Features.java does more with than list", () => {
    for (const [from, to] of [
      ["all() {", "all() { DemoFeature.prepare(engine);"],
      ["new DemoFeature(engine),", "DemoFeature.create(engine),"],
      ["new DemoFeature(engine),", "DemoFeature.wrap(new DemoFeature(engine)),"],
      ["new DemoFeature(engine),", "wrap(new DemoFeature(engine), other),"],
      ["new DemoFeature(engine),", "wrap(other, new DemoFeature(engine), other),"],
      ["new DemoFeature(engine),", "new DemoFeature(engine), new DemoFeature.Inner(engine),"],
    ] as const) {
      expect(FEATURES).toContain(from);
      const base = new Map(demo).set("Features", FEATURES.replace(from, to));
      // Around the handlers, and in one handler only.
      for (const [was, is] of [
        ["return 1; }\n", "return 2; }\n"],
        ["b();", "c();"],
      ] as const) {
        const head = new Map(base).set("DemoFeature", feature.replace(was, is));
        expect(changedKinds("DemoFeature", base, head), to).toBeNull();
        expect(changedKinds("DemoFeature", demo, head), to).toBeNull();
      }
    }
    // The same goes for a class that such a feature uses.
    const helped = new Map(demo)
      .set("Features", FEATURES.replace("all() {", "all() { DemoFeature.prepare(engine);"))
      .set("DemoFeature", feature.replace("return 1; }\n", "return Help.one(); }\n"))
      .set("Help", "final class Help { static int one() { return 1; } }");
    const changed = new Map(helped).set("Help", "final class Help {}");
    expect(changedKinds("Help", helped, changed)).toBeNull();
  });

  it("sees through comments and layout, not through strings", () => {
    expect(sameJava("a(); // x", "a();\n/* y */")).toBe(true);
    expect(sameJava('a("//x");', 'a("//y");')).toBe(false);
  });

  it("reads escapes and text blocks as the compiler does", () => {
    const { raw } = String;
    // The escape is a line break and ends the comment.
    expect(sameJava(raw`// x \u000a a();`, raw`// x \u000a b();`)).toBe(false);
    expect(sameJava("// x\ra();", "// x\rb();")).toBe(false);
    expect(sameJava(raw`a("\\u000a");`, raw`a("\\u000b");`)).toBe(false);
    expect(sameJava(raw`a("""\n \""" // x""");`, raw`a("""\n \""" // y""");`)).toBe(false);
  });

  const planEngine = (name: string, base: EngineSources, head: EngineSources): string | null => {
    const plan = new ModePlan();
    planJava(name, base, head, programs, suites, plan);
    return plan.value();
  };
  const change = (name: string, from: string, to: string): string | null => {
    expect(javaSource(name)).toContain(from);
    return planEngine(name, engine, engineWith({ [name]: javaSource(name).replace(from, to) }));
  };

  const features = [...engine.keys()].filter((name) => /\wFeature$/.test(name));
  const code = (name: string): string => javaSource(name).replace(/\/\*[^]*?\*\/|\/\/.*/g, "");
  /** Does the server or the engine call into the class, other than to register its handlers? */
  const hasOtherWaysIn = (name: string): boolean =>
    /@EventHandler\b|@Override(?!\s+void register\()/.test(
      code(name).replace(/^ {5,}@Override/gm, ""), // of a class within a method
    );

  it("takes every real feature class apart", () => {
    expect(features.length).toBeGreaterThan(30);
    for (const name of features) {
      expect(javaSource("Features")).toContain(`new ${name}(engine),`);
      const around = engineWith({ [name]: `${javaSource(name)};` });
      if (/void register\(Kinds on\) \{\s*\}/.test(javaSource(name))) {
        // Only builtins: no kind can tell who uses it.
        expect(changedKinds(name, engine, around), name).toBeNull();
        continue;
      }
      const handler = /^ {8}on\.\w+\((?:"\w+"|List\.of\([^)]*\)),\s+\(\w+, \w+(?:, \w+)?\) ->/m;
      expect(javaSource(name), name).toMatch(handler);
      const inside = javaSource(name).replace(handler, "$& probe +");
      const kinds = changedKinds(name, engine, engineWith({ [name]: inside }));
      expect(kinds?.length, name).toBeGreaterThan(0);
      if (hasOtherWaysIn(name)) expect(changedKinds(name, engine, around), name).toBeNull();
      else expect(changedKinds(name, engine, around), name).toEqual(expect.arrayContaining(kinds!));
    }
    expect(features.some(hasOtherWaysIn)).toBe(true);
    expect(features.every(hasOtherWaysIn)).toBe(false);
  });

  // The planner has to know every way into a feature class. Look at how
  // `isEntry` and `readFeature` judge a new one before adjusting this.
  it("pins the ways into a feature class", () => {
    const overridable = ["Evaluator", "Feature"].flatMap(
      (name) =>
        [...code(name).matchAll(/^ {4}(?! |\}|@)([^=;{]*?)(\w+)\([^=;{]*[;{]/gm)]
          .filter(([, modifiers]) => !/\b(?:final|static|private)\b/.test(modifiers as string))
          .map((method) => method[2] as string)
          .filter((method) => method !== name), // the constructor
    );
    expect(overridable).toEqual([
      "register",
      "playerJoins",
      "playerQuits",
      "registerBuiltins",
      "programEnds",
    ]);
    expect(code("Evaluator")).toMatch(/^abstract class Evaluator \{$/m);
    expect(code("Feature")).toMatch(/^abstract class Feature extends Evaluator \{$/m);
    for (const name of features) {
      const [declaration] = /^.*\bclass [^]*?\{/m.exec(code(name)) ?? [];
      const usual = `final class ${name} extends Feature`;
      expect([`${usual} {`, `${usual} implements Listener {`]).toContain(declaration);
      expect(/@EventHandler\b/.test(code(name)), name).toBe(
        declaration === `${usual} implements Listener {`,
      );
    }
  });

  it("runs everything for a feature's part in every program", () => {
    const cleared = "Sidebars.clearAll()";
    expect(change("SidebarsFeature", cleared, `${cleared}; probe()`)).toBe("all");
    const quits = "void playerQuits(Player player) {";
    expect(change("SidebarsFeature", quits, `${quits} probe();`)).toBe("all");
    const breaks = "public void onBlockBreak(BlockBreakEvent event) {";
    expect(change("BlockEventsFeature", breaks, `${breaks} probe();`)).toBe("all");
    expect(change("BlockEventsFeature", breaks, `/** Changed. */ ${breaks}`)).toBeNull();
  });

  it("runs the suites of the samples that use a changed handler", () => {
    // Only one suite is named for each: a full list would change with every new sample.
    const expectKinds = (
      [name, from, to]: readonly [string, string, string],
      expected: readonly string[],
      known: string,
    ): void => {
      const head = engineWith({ [name]: javaSource(name).replace(from, to) });
      const kinds = changedKinds(name, engine, head) ?? [];
      expect(kinds, name).toEqual(expected);
      const using = [...programs]
        .filter(([, used]) => kinds.some((kind) => used.has(kind)))
        .flatMap(([sample]) => suitesOfSample(sample, suites) ?? []);
      expect(using, name).toContain(known);
      expect(change(name, from, to), name).toBe([...new Set(using)].sort().join(","));
    };
    const line = 'on.statement("executeConsoleCommand", (stmt, ctx, cont) -> {';
    expectKinds(
      ["ConsoleFeature", line, `${line} probe();`],
      ["executeConsoleCommand"],
      "consolecmd",
    );
    expectKinds(["WorldFeature", "l.getX()", "l.getY()"], ["xOf", "yOf", "zOf"], "world");
    expectKinds(
      ["PlayerStateFeature", "clampHealth(value * 2.0", "clampHealth(value * 3.0"],
      // The helper is outside the handlers, so these are all kinds of the class.
      [
        "addToExpr",
        "applyPotion",
        "experienceOf",
        "foodLevelOf",
        "gameModeOf",
        "gameModeType",
        "heal",
        "healthOf",
        "isSprinting",
        "levelOf",
        "maxHealthOf",
        "removeFromExpr",
        "removePotion",
        "saturationOf",
        "setExperience",
        "setFoodLevel",
        "setGameMode",
        "setHealth",
        "setLevel",
        "setMaxHealth",
        "setSaturation",
        "showExperience",
        "showRealExperience",
      ],
      "state",
    );
    expect(change("SidebarsFeature", "Sidebars.clear(target)", "probe()")).toBe("sidebar");
    // `eventPlayer` is only in the spawn sample, which has no suite.
    const eventPlayer = 'on.expression("eventPlayer", (expr, ctx) -> ';
    const owner = [...engine.keys()].find((name) => javaSource(name).includes(eventPlayer));
    expect(change(owner as string, eventPlayer, `${eventPlayer}probe() ? null : `)).toBe("");
    expect(change("ConsoleFeature", "/** Console:", "/** The console:")).toBeNull();
  });

  it("runs everything for code that the features share", () => {
    const shared = [
      "Commands",
      "Engine",
      "Evaluator",
      "Feature",
      "Items",
      "Kinds",
      "Texts",
      "Values",
    ];
    for (const name of [...shared, "Variables", "SkriptTsPlugin"]) {
      const head = engineWith({ [name]: `${javaSource(name)};` });
      expect(planEngine(name, engine, head), name).toBe("all");
    }
    expect(planEngine("New", engine, engineWith({ New: "class New {}" }))).toBe("all");
    expect(change("Features", "private Features()", "Features()")).toBe("all");
  });

  // What adding or removing a feature takes: its class, perhaps a helper
  // class of its own, and one line in Features.java.
  it("runs only the feature's suites when one is added or removed", () => {
    const without = engineWith({
      Features: javaSource("Features").replace(/ *new ChunkTagsFeature\(engine\),\n/, ""),
      ChunkTagsFeature: null,
      ChunkTags: null,
    });
    for (const name of ["Features", "ChunkTagsFeature", "ChunkTags"]) {
      expect(planEngine(name, without, engine), name).toBe("chunktags");
      expect(planEngine(name, engine, without), name).toBe("chunktags");
    }
    // The class was there before: the line alone brings in its kinds.
    const unlisted = engineWith({ Features: without.get("Features") as string });
    expect(planEngine("Features", unlisted, engine)).toBe("chunktags");
    // Its helper class starts to serve others.
    const helper = `${javaSource("ChunkTags")};`;
    const spread = { ChunkTags: helper, Values: `${javaSource("Values")} ChunkTags` };
    expect(planEngine("ChunkTags", engine, engineWith({ ChunkTags: helper }))).toBe("chunktags");
    expect(planEngine("ChunkTags", engine, engineWith(spread))).toBe("all");
    // The order only matters between features that hear of events.
    const swapped = (first: string, second: string): string | null => {
      const [one, other] = [`new ${first}(engine),`, `new ${second}(engine),`];
      const source = javaSource("Features").replace(one, "@").replace(other, one);
      const head = engineWith({ Features: source.replace("@", other) });
      return planEngine("Features", engine, head);
    };
    expect(swapped("AreasFeature", "AudioFeature")).toBe("");
    expect(swapped("AreasFeature", "BlockEventsFeature")).toBe("all");
  });

  it("knows every place that makes up a node of another kind", () => {
    const places = [...engine].filter(([, source]) => source.includes('.put("kind"'));
    expect(places.map(([name]) => name)).toEqual(["PlayerStateFeature"]);
    const source = javaSource("PlayerStateFeature");
    expect(source.match(/\.put\("kind"/g)).toHaveLength(1);
    for (const [kind, statement] of Object.entries(REWRITTEN_KINDS)) {
      if (kind === "levelOf") continue; // the default branch
      expect(source).toContain(`case "${statement}" -> "${kind}";`);
    }
  });

  it("maps the self-contained classes to the suites that reach them", () => {
    const changed = (name: string): string | null =>
      planEngine(name, engine, engineWith({ [name]: `${javaSource(name)};` }));
    expect(Object.keys(MODULE_FEATURES).map((name) => `${name}: ${changed(name)}`)).toEqual([
      "Cloudflare: cfjournal,cloudflare,packdist",
      "Database: skriptdb",
      "Files: http,skutil",
      "Paint: paint",
      "Placeholders: ersatz",
      "R2Signer: cfjournal,cloudflare,packdist",
      "Timers: sharpsk",
      "UrlPolicy: http",
      "Urls: http",
      "WebSockets: mundosk,mundosk-border",
    ]);
  });

  // A new reference may let other suites reach the class: look at it,
  // then adjust MODULE_FEATURES or this list.
  it("pins who refers to them", () => {
    const names = [...engine.keys()].sort();
    const code = new Map(
      names.map((name) => [name, javaSource(name).replace(/\/\*[^]*?\*\/|\/\/.*|^import.*/gm, "")]),
    );
    const users = (module: string): string =>
      names
        .filter((name) => name !== module && new RegExp(`\\b${module}\\b`).test(code.get(name)!))
        .join(" ");
    const pinned = Object.keys(MODULE_FEATURES)
      .filter((name) => name !== "Files") // shares its name with java.nio.file.Files
      .map((name) => `${name}: ${users(name)}`);
    expect(pinned).toEqual([
      "Cloudflare: SkriptTsPlugin",
      "Database: SkriptTsPlugin Texts Variables", // the DataSource type
      "Paint: PaintFeature Variables", // the Shape and Fill types
      "Placeholders: SkriptTsPlugin",
      "R2Signer: Cloudflare",
      "Timers: SkriptTsPlugin",
      "UrlPolicy: Urls",
      "Urls: SkriptTsPlugin",
      "WebSockets: SkriptTsPlugin",
    ]);
    expect(names.filter((name) => code.get(name)!.includes("net.krz.skriptts.Files"))).toEqual([
      "SkriptTsPlugin",
    ]);
  });
});

describe("planDependencies", () => {
  const lock = readFileSync(join(root, "pnpm-lock.yaml"), "utf8");
  const plan = (head: string): (string | null)[] => {
    const plans = plansFor();
    planDependencies(lock, head, plans);
    return [plans.skript.value(), plans.engine.value()];
  };
  // Give a package another hash, as a new version would.
  const bump = (name: string): string => {
    const entry = new RegExp(`(\\n  '?${name}@[^\\n]*:\\n    resolution: \\{integrity: sha512-)`);
    expect(lock).toMatch(entry);
    return lock.replace(entry, "$1x");
  };

  it("runs everything when the bots change, however indirectly", () => {
    expect(plan(bump("mineflayer"))).toEqual(["all", "all"]);
    expect(plan(bump("minecraft-data"))).toEqual(["all", "all"]);
  });

  it("runs a few suites when the CLI's own tools change", () => {
    expect(plan(bump("tsx"))).toEqual([SMOKE_SUITES.join(), SMOKE_SUITES.join()]);
  });

  it("runs nothing for the development tools", () => {
    expect(plan(lock)).toEqual([null, null]);
    expect(plan(bump("vitest"))).toEqual([null, null]);
  });

  it("does not guess when the lockfile looks unfamiliar", () => {
    expect(() => plan("lockfileVersion: '99'\n")).toThrow();
  });
});

// The same rules on programs written out here, apart from the samples:
// what comes out is known without asking the code under test.
describe("four small programs", () => {
  const text = (value: string) => ({ kind: "string", value });
  const program = (...body: readonly unknown[]) => ({
    kind: "script",
    body: [{ kind: "event", event: "join", body }],
  });
  const player = { kind: "player" };
  const irs = {
    place: program({ kind: "send", target: player, message: { kind: "xOf", target: player } }),
    health: program({
      kind: "if",
      cond: { kind: "isSet", target: { kind: "healthOf", target: player } },
      then: [{ kind: "extStmt", id: "skript-ts:notify", args: { text: text("hurt") } }],
    }),
    level: program({ kind: "addToExpr", target: { kind: "levelOf", target: player }, value: 1 }),
    console: program({ kind: "executeConsoleCommand", command: text("say hi") }),
  };
  const used = new Map(Object.entries(irs).map(([name, ir]) => [name, featuresOf(ir)]));
  // One suite of its own name each.
  const own = new Suites(
    new Map(Object.keys(irs).map((name) => [`${name}.behavior.ts`, ""])),
    new Set(Object.keys(irs)),
  );
  const planned = (name: string, from: string, to: string): string | null => {
    expect(javaSource(name)).toContain(from);
    const plan = new ModePlan();
    const head = engineWith({ [name]: javaSource(name).replace(from, to) });
    planJava(name, engine, head, used, own, plan);
    return plan.value();
  };

  it("reads every node, however deep, and the engine builtins", () => {
    const found = Object.fromEntries([...used].map(([name, kinds]) => [name, [...kinds].sort()]));
    expect(found).toEqual({
      place: ["event", "player", "script", "send", "xOf"],
      health: [
        "event",
        "ext:notify",
        "extStmt",
        "healthOf",
        "if",
        "isSet",
        "player",
        "script",
        "string",
      ],
      level: ["addToExpr", "event", "levelOf", "player", "script"],
      console: ["event", "executeConsoleCommand", "script", "string"],
    });
  });

  it("runs exactly those that use a changed handler", () => {
    const line = 'on.statement("executeConsoleCommand", (stmt, ctx, cont) -> {';
    expect(planned("ConsoleFeature", line, `${line} probe();`)).toBe("console");
    expect(planned("WorldFeature", "l.getX()", "l.getY()")).toBe("place");
    expect(
      planned("PlayerStateFeature", "clampHealth(value * 2.0", "clampHealth(value * 3.0"),
    ).toBe("health,level");
    expect(planned("SidebarsFeature", "Sidebars.clear(target)", "probe()")).toBe("");
  });

  it("knows the values that are written by another kind's handler", () => {
    expect(REWRITTEN_KINDS).toEqual({
      experienceOf: "setExperience",
      foodLevelOf: "setFoodLevel",
      healthOf: "setHealth",
      levelOf: "setLevel",
      maxHealthOf: "setMaxHealth",
      saturationOf: "setSaturation",
    });
  });
});
