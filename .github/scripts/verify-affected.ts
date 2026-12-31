// Which behavior suites can a change affect? The decisions behind
// verify-plan.ts, free of I/O (tests/verify-affected.test.ts).
//
// `main` is known good, so a suite none of whose inputs changed would
// only repeat a known result. Whatever cannot be told apart runs
// everything: a missed suite is worse than a slow run.

export const MODES = ["skript", "engine"] as const;
export type Mode = (typeof MODES)[number];

/**
 * What one mode has to run, each suite with the reasons it was chosen.
 * No suite at all still means a load check: the server boots and loads
 * every script.
 */
export class ModePlan {
  /** Why the mode runs, for reasons that name no suite of their own. */
  readonly loadCheck: string[] = [];
  /** Why every suite runs; empty when only `suites` do. */
  readonly all: string[] = [];
  readonly suites = new Map<string, string[]>();

  addSuites(names: readonly string[], reason: string): void {
    if (names.length === 0) this.loadCheck.push(reason);
    for (const name of names) this.suites.set(name, [...(this.suites.get(name) ?? []), reason]);
  }

  /** null: do not run; "all"; or suite names, comma-separated (may be empty). */
  value(): string | null {
    if (this.all.length > 0) return "all";
    if (this.suites.size === 0 && this.loadCheck.length === 0) return null;
    return [...this.suites.keys()].sort().join(",");
  }
}

// --- samples and their suites -------------------------------------------

/**
 * Samples whose suites are not simply the one of the same name. A new
 * sample or suite that fits neither fails tests/verify-affected.test.ts.
 */
export const SUITES_OF_SAMPLE: Readonly<Record<string, readonly string[]>> = {
  env: ["http"], // the http suite drives /envshow
  events3: ["events3", "fishing", "fishing2"],
  loadorder2: ["loadorder1"], // one suite for the pair
  mundosk: ["mundosk", "mundosk-border"],
  // It sets the damage of every hit, which gameplay measures.
  eventctx: ["gameplay"],
  // No suite drives these, and what they do for other players is limited
  // to chat messages: they only have to load.
  chain: [],
  fnhandles: [],
  literals: [],
  spawn: [],
  tagged: [],
};

/** The suites of a sample, or null when it has no known ones. */
export function suitesOfSample(sample: string, suites: ReadonlySet<string>): string[] | null {
  const listed = SUITES_OF_SAMPLE[sample];
  if (listed !== undefined) return listed.filter((name) => suites.has(name));
  return suites.has(sample) ? [sample] : null;
}

/** Suites that look into the example resource pack itself. */
export const PACK_SUITES: Readonly<Record<Mode, readonly string[]>> = {
  skript: ["fontui"],
  engine: ["cfjournal", "fontui", "packdist"],
};

/**
 * For a change to the part of the CLI that sets up a run. Every suite
 * passes through the same code, so a few that each depend on something
 * it provides will do: a wiped player state (welcome), the console
 * (kit), the built pack (fontui, packdist), PlaceholderAPI (ersatz).
 */
export const SMOKE_SUITES: readonly string[] = ["ersatz", "fontui", "kit", "packdist", "welcome"];

/**
 * For a change to the bot library (src/behavior.ts): together these
 * call everything it offers that any suite uses.
 */
export const BOT_SUITES: readonly string[] = [
  "customitems",
  "display",
  "events2",
  "events3",
  "events4",
  "fishing",
  "fontui",
  "gameplay",
  "gui",
  "gui2",
  "move",
  "music",
  "packdist",
  "state",
  "welcome",
  "worldcrash",
];

/**
 * World migrations. `skript-ts world` reads the drawing and the build
 * emits nothing for it, so these suites go by path.
 */
export const WORLD_SUITES: readonly string[] = ["worldcrash", "worldmap"];

/** The suites that .github/scripts/verify-engine.env switches on. */
export const CREDENTIAL_SUITES: readonly string[] = ["cfjournal", "cloudflare", "packdist"];

// --- changed paths --------------------------------------------------------

export type Effect =
  | { kind: "none" }
  /** Judged by what the build emits. */
  | { kind: "emit" }
  /** Judged by comparing the dependencies the lockfile resolves to. */
  | { kind: "dependencies" }
  /** Judged by comparing the Java sources. */
  | { kind: "java"; name: string }
  /** `emit`: judged by what the build emits as well. */
  | { kind: "suites"; suites: readonly string[]; modes: readonly Mode[]; emit?: true }
  | { kind: "all"; modes: readonly Mode[] };

const ENGINE_SOURCES = "engine/src/main/java/net/krz/skriptts/";

/** The first matching rule decides; a path that matches none runs everything. */
const PATH_RULES: readonly (readonly [RegExp, Effect])[] = [
  [/^(docs|skills|tests|tools|\.githooks)\//, { kind: "none" }],
  [/^[^/]*\.md$|^LICENSE$|^\.gitignore$/, { kind: "none" }],
  // The image of `verify --container`, which CI does not use.
  [/^docker\/verify\//, { kind: "none" }],
  [/^engine\/(tests\/|test\.sh$)/, { kind: "none" }],
  [/^engine\//, { kind: "all", modes: ["engine"] }],
  [/^src\/behavior\.ts$/, { kind: "suites", suites: BOT_SUITES, modes: MODES }],
  [
    /^(src\/world\/|src\/cli\/(block-states|world)\.ts$|examples\/worldmap\.ts$)/,
    { kind: "suites", suites: WORLD_SUITES, modes: ["engine"], emit: true },
  ],
  // `verify` does not pass through these, but the build may.
  [/^src\/cli\/(material-names|probe|probe-host|skills|type-names|watch)\.ts$/, { kind: "emit" }],
  // The rest of the CLI runs both the build and `verify`. Which suites
  // --suites selects is up to the unit tests: no run would show it.
  [
    /^(bin\/|src\/cli(\.ts$|\/))/,
    { kind: "suites", suites: SMOKE_SUITES, modes: MODES, emit: true },
  ],
  [/^(src|examples)\//, { kind: "emit" }],
  [/^(fontchar|resourcepack)-registry\.json$|^tsconfig\.json$/, { kind: "emit" }],
  [/^(tsconfig\.build\.json|vite\.config\.ts)$/, { kind: "none" }],
  [/^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml)$/, { kind: "dependencies" }],
  // The Paper and Skript builds, and the world.
  [/^\.github\/scripts\/verify-sandbox\.sh$/, { kind: "all", modes: MODES }],
  [
    /^\.github\/scripts\/verify-engine\.env$/,
    { kind: "suites", suites: CREDENTIAL_SUITES, modes: ["engine"] },
  ],
  // Shows that the jobs still start what was planned.
  [
    /^\.github\/(workflows\/verify\.yml|scripts\/verify-(plan|affected)\.ts)$/,
    { kind: "suites", suites: SMOKE_SUITES, modes: MODES },
  ],
  [/^\.github\//, { kind: "none" }],
];

export function effectOfPath(path: string): Effect {
  const suite = /^examples\/behavior\/([^/]+)\.behavior\.ts$/.exec(path)?.[1];
  if (suite !== undefined) return { kind: "suites", suites: [suite], modes: MODES };
  // Anything else in there would be a helper that suites share.
  if (path.startsWith("examples/behavior/")) return { kind: "all", modes: MODES };
  if (path.startsWith(ENGINE_SOURCES) && path.endsWith(".java")) {
    return { kind: "java", name: path.slice(ENGINE_SOURCES.length, -".java".length) };
  }
  return PATH_RULES.find(([pattern]) => pattern.test(path))?.[1] ?? { kind: "all", modes: MODES };
}

/** Does it take both sides, built, to judge the effect? */
export const needsComparison = (effect: Effect): boolean =>
  effect.kind === "suites" ? effect.emit === true : !["none", "all"].includes(effect.kind);

// --- emitted files ----------------------------------------------------------

/** Add what a difference in one file of the build output affects. */
export function planEmitted(
  file: string,
  suites: ReadonlySet<string>,
  plans: Record<Mode, ModePlan>,
): void {
  const reason = `${file} changed`;
  // Only used to report positions, and only read by people.
  if (file.endsWith(".sk.map.json") || file === "skript-ts.capabilities.json") return;
  if (file === "example.zip" || file === "example.resourcepack.json") {
    for (const mode of MODES) plans[mode].addSuites(PACK_SUITES[mode], reason);
    return;
  }
  const match = /^([^/]+)(\.sk|\.ir\.json)$/.exec(file);
  const affected = match === null ? null : suitesOfSample(match[1] as string, suites);
  if (match === null || affected === null) {
    for (const mode of MODES) plans[mode].all.push(`${reason}, which no rule knows`);
    return;
  }
  plans[match[2] === ".sk" ? "skript" : "engine"].addSuites(affected, reason);
}

// --- the engine -------------------------------------------------------------

/** Java source as tokens, without comments and white space. */
function javaTokens(source: string): string[] {
  const token =
    /\/\/[^\n]*|\/\*[^]*?\*\/|\s+|"""[^]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|[\w$]+|->|[^]/g;
  return (source.match(token) ?? []).filter(
    (text) => !/^\s/.test(text) && !text.startsWith("//") && !text.startsWith("/*"),
  );
}

export const sameJava = (a: string, b: string): boolean =>
  javaTokens(a).join(" ") === javaTokens(b).join(" ");

interface Dispatch {
  /** The code of `case "<kind>"` in every `switch (kind(...))`. */
  cases: Map<string, string>;
  /** Everything else, `default` included. */
  rest: string;
}

/** Take the engine's switches over the node kind apart; null if they look unfamiliar. */
function splitDispatch(source: string): Dispatch | null {
  const tokens = javaTokens(source);
  const cases = new Map<string, string>();
  const rest: string[] = [];
  const step = (token: string | undefined): number =>
    token === "{" || token === "(" ? 1 : token === "}" || token === ")" ? -1 : 0;
  let switches = 0;
  let i = 0;
  while (i < tokens.length) {
    if (tokens.slice(i, i + 4).join(" ") !== "switch ( kind (") {
      rest.push(tokens[i++] as string);
      continue;
    }
    switches++;
    while (tokens[i] !== "{") {
      if (i >= tokens.length) return null;
      rest.push(tokens[i++] as string);
    }
    rest.push(tokens[i++] as string);
    while (tokens[i] !== "}") {
      const labels: string[] = [];
      const isDefault = tokens[i] === "default";
      if (!isDefault && tokens[i] !== "case") return null;
      for (i++; tokens[i] !== "->"; i++) {
        const label = tokens[i];
        if (label === ",") continue;
        if (label === undefined || !/^"[^"]+"$/.test(label)) return null;
        labels.push(label.slice(1, -1));
      }
      i++;
      // A block, or one expression up to its semicolon.
      const block = tokens[i] === "{";
      const body: string[] = [];
      let depth = 0;
      do {
        if (i >= tokens.length) return null;
        depth += step(tokens[i]);
        body.push(tokens[i++] as string);
      } while (depth > 0 || (!block && tokens[i - 1] !== ";"));
      if (isDefault) rest.push("default", ...body);
      for (const label of labels) {
        cases.set(label, `${cases.get(label) ?? ""}\n${switches}: ${body.join(" ")}`);
      }
    }
  }
  return { cases, rest: rest.join(" ") };
}

/**
 * Statements that the engine rewrites into a node of another kind, so
 * that a program can reach that kind's code without containing it.
 */
export const REWRITTEN_KINDS: Readonly<Record<string, string>> = {
  healthOf: "setHealth",
  maxHealthOf: "setMaxHealth",
  foodLevelOf: "setFoodLevel",
  saturationOf: "setSaturation",
  experienceOf: "setExperience",
  levelOf: "setLevel",
};

/**
 * The node kinds whose code differs between two versions of
 * Engine.java, or null when anything outside of them differs.
 */
export function changedKinds(base: string, head: string): string[] | null {
  const before = splitDispatch(base);
  const after = splitDispatch(head);
  if (before === null || after === null || before.rest !== after.rest) return null;
  const changed = [...new Set([...before.cases.keys(), ...after.cases.keys()])].filter(
    (kind) => before.cases.get(kind) !== after.cases.get(kind),
  );
  return [...changed, ...changed.flatMap((kind) => REWRITTEN_KINDS[kind] ?? [])].sort();
}

/**
 * Engine classes that only serve certain features, with the features of
 * a program (see featuresOf) that reach them. The test pins who refers
 * to each class; a class that is not listed affects every suite.
 */
export const MODULE_FEATURES: Readonly<Record<string, RegExp>> = {
  ChunkTags: /^(set|has|delete)?chunkTag$/i,
  Cloudflare: /^ext:cf/,
  Database: /^ext:(db|dataSource)/,
  Files: /^ext:(file|dir)/,
  Paint: /^(paint|\w+Fill|(cuboid|cylinder|line|sphere)Shape)$/,
  Placeholders: /^ext:(placeholder|setPlaceholder)/,
  R2Signer: /^ext:cf/,
  Timers: /^ext:timer/,
  UrlPolicy: /^ext:http/,
  Urls: /^ext:http/,
  WebSockets: /^ext:ws/,
};

/**
 * What a program (.ir.json) uses: the kinds of its nodes, and
 * "ext:<name>" for each engine builtin.
 */
export function featuresOf(ir: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(ir)) {
    for (const item of ir) featuresOf(item, found);
  } else if (typeof ir === "object" && ir !== null) {
    const { kind, id } = ir as { kind?: unknown; id?: unknown };
    if (typeof kind === "string") {
      found.add(kind);
      if (kind.startsWith("ext") && typeof id === "string") found.add(`ext:${id.split(":").pop()}`);
    }
    for (const value of Object.values(ir)) featuresOf(value, found);
  }
  return found;
}

/**
 * Add what a change to one engine class affects. A side is null when
 * the file does not exist there; `programs` maps a sample to its
 * features.
 */
export function planJava(
  name: string,
  base: string | null,
  head: string | null,
  programs: ReadonlyMap<string, ReadonlySet<string>>,
  suites: ReadonlySet<string>,
  plan: ModePlan,
): void {
  const file = `${name}.java`;
  if (base === null || head === null) {
    plan.all.push(`${file} was added or removed`);
    return;
  }
  if (sameJava(base, head)) return; // comments and layout
  let uses: (feature: string) => boolean;
  let what: string;
  const module = MODULE_FEATURES[name];
  if (module !== undefined) {
    uses = (feature) => module.test(feature);
    what = file;
  } else {
    const kinds = name === "Engine" ? changedKinds(base, head) : null;
    if (kinds === null) {
      plan.all.push(`${file} changed in code that suites share`);
      return;
    }
    uses = (feature) => kinds.includes(feature);
    what = `${file} (${kinds.join(", ")})`;
  }
  // The new jar has to load, whether or not a sample uses the code.
  plan.loadCheck.push(`${what} changed`);
  for (const [sample, features] of programs) {
    if (![...features].some(uses)) continue;
    const affected = suitesOfSample(sample, suites);
    if (affected === null) plan.all.push(`${what} changed, used by ${sample}, which has no suite`);
    else plan.addSuites(affected, `${what} changed, used by ${sample}`);
  }
}

// --- dependencies -------------------------------------------------------------

/**
 * Everything `root` pulls in according to pnpm-lock.yaml, as sorted
 * text to compare. Throws when the file does not look as expected.
 */
export function resolvedDependencies(lockfile: string, root: string): string {
  // A second document in front describes pnpm itself.
  const lines = (lockfile.split(/^---$/m).pop() as string).split("\n");
  const section = (name: string): Map<string, string[]> => {
    const start = lines.indexOf(`${name}:`);
    if (start < 0) throw new Error(`pnpm-lock.yaml has no ${name}`);
    const entries = new Map<string, string[]>();
    let entry: string[] = [];
    for (const line of lines.slice(start + 1)) {
      if (/^\S/.test(line)) break;
      const key = /^ {2}(\S.*?):(?: (.*))?$/.exec(line);
      if (key !== null) {
        entry = [];
        entries.set((key[1] as string).replace(/^'|'$/g, ""), entry);
      } else if (line.trim() !== "") {
        entry.push(line);
      }
    }
    return entries;
  };
  const packages = section("packages");
  const snapshots = section("snapshots");
  const project = section("importers").get(".") ?? [];
  const at = project.findIndex((line) => line.trim().replace(/['":]/g, "") === root);
  const version = /^ +version: (\S+)$/.exec(project[at + 2] ?? "")?.[1];
  if (at < 0 || version === undefined) throw new Error(`pnpm-lock.yaml does not list ${root}`);

  const seen = new Map<string, string>();
  const visit = (id: string): void => {
    if (seen.has(id)) return;
    const snapshot = snapshots.get(id);
    const info = packages.get(id.replace(/\(.*$/, ""));
    if (snapshot === undefined || info === undefined) {
      throw new Error(`pnpm-lock.yaml does not resolve ${id}`);
    }
    seen.set(id, info.filter((line) => line.includes("integrity:")).join());
    let inDependencies = false;
    for (const line of snapshot) {
      const heading = /^ {4}(\w+):/.exec(line)?.[1];
      if (heading !== undefined) {
        inDependencies = heading === "dependencies" || heading === "optionalDependencies";
        continue;
      }
      const dependency = /^ {6}(\S+): (\S+)$/.exec(line);
      if (!inDependencies || dependency === null) continue;
      const name = (dependency[1] as string).replace(/^'|'$/g, "");
      const target = (dependency[2] as string).replace(/^'|'$/g, "");
      // An alias names the whole package instead of a version.
      visit(snapshots.has(target) ? target : `${name}@${target}`);
    }
  };
  visit(`${root}@${version}`);
  return [...seen]
    .map((entry) => entry.join(" "))
    .sort()
    .join("\n");
}

/** Add what a difference between two lockfiles affects. */
export function planDependencies(base: string, head: string, plans: Record<Mode, ModePlan>): void {
  const changed = (root: string): boolean =>
    resolvedDependencies(base, root) !== resolvedDependencies(head, root);
  // The bots.
  if (changed("mineflayer")) {
    for (const mode of MODES) plans[mode].all.push("mineflayer or its dependencies changed");
  }
  // They run and check the CLI. What it emits is compared by the unit
  // tests; the comparison here has one set of dependencies only.
  for (const root of ["tsx", "typescript"]) {
    if (!changed(root)) continue;
    for (const mode of MODES) {
      plans[mode].addSuites(SMOKE_SUITES, `${root} or its dependencies changed`);
    }
  }
}
