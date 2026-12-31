import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildProject } from "../src/cli/project.js";
import {
  BOT_SUITES,
  changedKinds,
  CREDENTIAL_SUITES,
  effectOfPath,
  type EngineSources,
  featuresOf,
  MODES,
  ModePlan,
  needsComparison,
  MODULE_FEATURES,
  PACK_SUITES,
  planDependencies,
  planEmitted,
  planJava,
  REWRITTEN_KINDS,
  sameJava,
  SMOKE_SUITES,
  SUITES_OF_SAMPLE,
  suitesOfSample,
  WORLD_SUITES,
} from "../.github/scripts/verify-affected.js";

const root = join(import.meta.dirname, "..");
const behaviorDir = join(root, "examples/behavior");
const engineDir = join(root, "engine/src/main/java/net/krz/skriptts");
const suites = new Set(
  readdirSync(behaviorDir)
    .filter((name) => name.endsWith(".behavior.ts"))
    .map((name) => basename(name, ".behavior.ts")),
);
const suiteSource = (name: string): string =>
  readFileSync(join(behaviorDir, `${name}.behavior.ts`), "utf8").replace(/\/\/.*/g, "");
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
    expect(unknown, "add a suite, or an entry to SUITES_OF_SAMPLE").toEqual([]);
  });

  it("reaches every suite from a sample", () => {
    const reached = new Set([...programs.keys()].flatMap((name) => suitesOfSample(name, suites)));
    const missed = [...suites].filter((name) => !reached.has(name)).sort();
    expect(missed, "name the sample in SUITES_OF_SAMPLE").toEqual(WORLD_SUITES);
  });

  it("runs a suite for a change to what it imports", () => {
    // The library itself is judged by its output, the bot library by
    // BOT_SUITES, and how the CLI runs a server by SMOKE_SUITES.
    const general = ["src/index.ts", "src/behavior.ts", "src/cli/server.ts"];
    const missed: string[] = [];
    for (const name of suites) {
      const imports = suiteSource(name).matchAll(/from "(\.\.?\/[^"]+)\.js"/g);
      for (const [, path] of imports) {
        const file = `${join("examples/behavior", path as string).replaceAll("\\", "/")}.ts`;
        if (general.includes(file)) continue;
        const effect = effectOfPath(file);
        const runs = effect.kind === "suites" && effect.suites.includes(name);
        if (!runs && effect.kind !== "all") missed.push(`${name}: ${file}`);
      }
    }
    expect(missed, "add a rule to PATH_RULES").toEqual([]);
  });

  it("lists only samples and suites that exist", () => {
    expect(Object.keys(SUITES_OF_SAMPLE).filter((name) => !programs.has(name))).toEqual([]);
    const named = [
      ...Object.values(SUITES_OF_SAMPLE).flat(),
      ...Object.values(PACK_SUITES).flat(),
      ...SMOKE_SUITES,
      ...BOT_SUITES,
      ...CREDENTIAL_SUITES,
    ];
    expect(named.filter((name) => !suites.has(name))).toEqual([]);
  });

  it("lists every suite that looks into the pack or the credentials", () => {
    const using = (text: string): string[] =>
      [...suites].filter((name) => suiteSource(name).includes(text)).sort();
    const pack = [...using("example.zip"), ...using("example.resourcepack.json")].sort();
    expect(PACK_SUITES.engine).toEqual([...new Set(pack)]);
    expect(CREDENTIAL_SUITES).toEqual(using("process.env.SKRIPTTS_CF_"));
  });

  it("covers the bot library as far as suites use it", () => {
    const library = readFileSync(join(root, "src/behavior.ts"), "utf8");
    const interfaces = new Map(
      [...library.matchAll(/^export interface (\w+) \{\n([^]*?)^\}/gm)].map((m) => [
        m[1] as string,
        (m[2] as string).replace(/\/\*\*[^]*?\*\/|\/\/.*/g, ""),
      ]),
    );
    const membersOf = (body: string): RegExpMatchArray[] => [
      ...body.matchAll(/^ {2}(?:readonly )?(\w+)(?:\([^]*?\))?: ([^]*?);$/gm),
    ];
    // Each method, and each part of what it returns: two methods that
    // return the same type fill it in with code of their own.
    const parts: string[][] = [];
    for (const [, method, type] of membersOf(interfaces.get("BehaviorBot") ?? "") as string[][]) {
      parts.push([method as string]);
      const fields = [...(type as string).matchAll(/(\w+): /g)].map((m) => m[1] as string);
      for (const [name, body] of interfaces) {
        if (!new RegExp(`\\b${name}\\b`).test(type as string)) continue;
        fields.push(...membersOf(body).map((m) => m[1] as string));
      }
      parts.push(...fields.map((field) => [method as string, field]));
    }
    // What a suite is given besides bots.
    const context = membersOf(interfaces.get("BehaviorContext") ?? "");
    parts.push(...context.map((m) => [m[1] as string]));
    const names = parts.map((part) => part.join("."));
    for (const name of ["waitForMessage", "position.x", "windowSlotItem.lore", "cursorItem.lore"]) {
      expect(names).toContain(name);
    }
    // As far as the text of a suite tells: it names both.
    const usedBy = (among: Iterable<string>): string[] => {
      const texts = [...among].map(suiteSource);
      return parts
        .filter((part) =>
          texts.some((text) => part.every((name) => new RegExp(`\\.${name}\\b`).test(text))),
        )
        .map((part) => part.join("."));
    };
    expect(usedBy(suites)).toEqual(expect.arrayContaining(["windowSlotItem.lore", "javaPath"]));
    expect(usedBy(BOT_SUITES)).toEqual(usedBy(suites));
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
      suites: ["kit"],
      modes: MODES,
    });
  });

  it("compares the output for every file of the CLI, on top of the suites", () => {
    const files = readdirSync(join(root, "src/cli")).map((name) => `src/cli/${name}`);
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

  it("runs a set of suites for the bot library", () => {
    expect(effectOfPath("src/behavior.ts")).toMatchObject({ suites: BOT_SUITES, modes: MODES });
  });

  it("runs everything for the server and for unknown paths", () => {
    for (const path of [
      ".github/scripts/verify-sandbox.sh",
      "examples/behavior/helper.ts",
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
  const plan = (file: string): (string | null)[] => {
    const plans = plansFor();
    planEmitted(file, suites, plans);
    return [plans.skript.value(), plans.engine.value()];
  };

  it("runs the sample's suites in the mode that reads the file", () => {
    expect(plan("kit.sk")).toEqual(["kit", null]);
    expect(plan("kit.ir.json")).toEqual([null, "kit"]);
    expect(plan("events3.sk")).toEqual(["events3,fishing,fishing2", null]);
  });

  it("only checks that a sample without suites loads", () => {
    expect(plan("spawn.sk")).toEqual(["", null]);
  });

  it("ignores what no server reads", () => {
    expect(plan("kit.sk.map.json")).toEqual([null, null]);
    expect(plan("skript-ts.capabilities.json")).toEqual([null, null]);
  });

  it("knows the example pack, and runs everything for other output", () => {
    expect(plan("example.zip")).toEqual(["fontui", "cfjournal,fontui,packdist"]);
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

  it("sees through comments and layout, not through strings", () => {
    expect(sameJava("a(); // x", "a();\n/* y */")).toBe(true);
    expect(sameJava('a("//x");', 'a("//y");')).toBe(false);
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

  it("takes every real feature class apart", () => {
    const names = [...engine.keys()].filter((name) => /\wFeature$/.test(name));
    expect(names.length).toBeGreaterThan(30);
    for (const name of names) {
      const head = engineWith({ [name]: `${javaSource(name)};` });
      expect(changedKinds(name, engine, head), name).not.toBeNull();
      expect(javaSource("Features")).toContain(`new ${name}(engine),`);
    }
  });

  it("runs the suites of the samples that use a changed handler", () => {
    const line = 'on.statement("executeConsoleCommand", (stmt, ctx, cont) -> {';
    expect(change("ConsoleFeature", line, `${line} probe();`)).toBe("consolecmd,consolehold");
    expect(change("WorldFeature", "l.getX()", "l.getY()")).toBe("world");
    // Reached through setHealth as well, which only `state` uses.
    expect(change("PlayerStateFeature", "clampHealth(value * 2.0", "clampHealth(value * 3.0")).toBe(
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
    // Reordering the list changes nothing: each kind has one handler.
    const [first, second] = ["new AreasFeature(engine),", "new AudioFeature(engine),"];
    const swapped = javaSource("Features")
      .replace(first, "@")
      .replace(second, first)
      .replace("@", second);
    expect(planEngine("Features", engine, engineWith({ Features: swapped }))).toBe("");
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
