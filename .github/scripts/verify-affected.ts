// Which behavior suites can a change affect? The decisions behind
// verify-plan.ts, free of I/O (tests/verify-affected.test.ts).
//
// `main` is known good, so a suite none of whose inputs changed would
// only repeat a known result. Whatever cannot be told apart runs
// everything: a missed suite is worse than a slow run.
//
// New features are for the engine alone, and the .sk output is kept as
// it is. So Skript mode only takes what can show there: the emitted .sk
// files, a suite that changed itself, and what sets up its server, where
// a few suites do. What drives the bots is the same in both modes, so the engine has to
// do for it. The daily run takes everything in both.

import type { Mode, Suites } from "./verify-suites.ts";

export type { Mode };
export const MODES: readonly Mode[] = ["skript", "engine"];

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
 * Samples that only have to load: no suite drives them, and what they do
 * for other players is limited to chat messages. Any other sample without
 * a suite runs everything. Which samples a suite drives, it says itself
 * (see verify-suites.ts).
 */
export const LOAD_ONLY: readonly string[] = ["chain", "fnhandles", "literals", "spawn", "tagged"];

/** The suites of a sample, or null when it has no known ones. */
export function suitesOfSample(sample: string, suites: Suites): string[] | null {
  if (!LOAD_ONLY.includes(sample) && suites.ofSample(sample, false).length === 0) return null;
  return suites.ofSample(sample);
}

/** Suites that look into the example resource pack itself. */
const PACK = /example\.(zip|resourcepack\.json)/;

/** Suites that .github/scripts/verify-engine.env switches on. */
const CREDENTIALS = /SKRIPTTS_CF_/;

/**
 * For a change to the part of the CLI that sets up a run. Every suite
 * passes through the same code, so a few that each depend on something
 * it provides will do: a wiped player state (welcome), the console
 * (kit), the built pack (fontui, packdist), PlaceholderAPI (ersatz).
 */
export const SMOKE_SUITES: readonly string[] = ["ersatz", "fontui", "kit", "packdist", "welcome"];

// --- changed paths --------------------------------------------------------

/**
 * Suites by name, or how to find them: what drives the world migrations
 * (`skript-ts world` reads the drawing, and the build emits nothing for
 * it), what uses the credentials, and the suite that the file is, with
 * those that import it.
 */
export type SuiteChoice = readonly string[] | "world" | "credentials" | "file";

export type Effect =
  | { kind: "none" }
  /** Judged by what the build emits. */
  | { kind: "emit" }
  /** Judged by comparing the dependencies the lockfile resolves to. */
  | { kind: "dependencies" }
  /** Judged by comparing the Java sources. */
  | { kind: "java"; name: string }
  /** `emit`: judged by what the build emits as well. */
  | { kind: "suites"; suites: SuiteChoice; modes: readonly Mode[]; emit?: true }
  | { kind: "all"; modes: readonly Mode[]; emit?: true };

export const ENGINE_SOURCES = "engine/src/main/java/net/krz/skriptts/";

/** The first matching rule decides; a path that matches none runs everything. */
const PATH_RULES: readonly (readonly [RegExp, Effect])[] = [
  [/^(docs|skills|tests|tools|\.githooks)\//, { kind: "none" }],
  [/^[^/]*\.md$|^LICENSE$|^\.gitignore$/, { kind: "none" }],
  [/^engine\/(tests\/|test\.sh$)/, { kind: "none" }],
  [/^engine\//, { kind: "all", modes: ["engine"] }],
  // The bots. Next to every suite goes through most of it.
  [/^src\/behavior\.ts$/, { kind: "all", modes: ["engine"] }],
  [
    /^(src\/addons\/world\/|src\/cli\/(block-states|world)\.ts$|examples\/worldmap\.ts$)/,
    { kind: "suites", suites: "world", modes: ["engine"], emit: true },
  ],
  // `verify` does not pass through these, but the build may.
  [/^src\/cli\/(material-names|probe|probe-host|skills|type-names|watch)\.ts$/, { kind: "emit" }],
  // The world that every suite runs in.
  [/^src\/cli\/test-world\.ts$/, { kind: "all", modes: MODES }],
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
    { kind: "suites", suites: "credentials", modes: ["engine"] },
  ],
  // Shows that the jobs still start what was planned.
  [
    /^\.github\/(workflows\/verify\.yml|scripts\/verify-(plan|affected|suites|split|times)\.(ts|sh))$/,
    { kind: "suites", suites: SMOKE_SUITES, modes: MODES },
  ],
  [/^\.github\//, { kind: "none" }],
];

/** `library`: the files that the bot library consists of (see libraryFiles). */
export function effectOfPath(path: string, library: ReadonlySet<string> = new Set()): Effect {
  const effect = effectByPath(path);
  if (!library.has(path) || effect.kind === "all") return effect;
  // A part of the bot library in a file of its own, which may serve the
  // build as well.
  return effect.kind === "emit"
    ? { kind: "all", modes: ["engine"], emit: true }
    : { kind: "all", modes: MODES };
}

function effectByPath(path: string): Effect {
  // A suite or a helper of suites.
  if (path.startsWith("examples/behavior/")) {
    return { kind: "suites", suites: "file", modes: MODES };
  }
  if (path.startsWith(ENGINE_SOURCES) && path.endsWith(".java")) {
    return { kind: "java", name: path.slice(ENGINE_SOURCES.length, -".java".length) };
  }
  return PATH_RULES.find(([pattern]) => pattern.test(path))?.[1] ?? { kind: "all", modes: MODES };
}

/**
 * The suites of an effect in one mode, without those that do nothing in
 * it. null for every suite: nothing is known to import that helper.
 */
export function chosenSuites(
  path: string,
  choice: SuiteChoice,
  mode: Mode,
  suites: Suites,
): readonly string[] | null {
  if (typeof choice !== "string") return suites.runningIn(mode, choice);
  if (choice === "credentials") return suites.using(CREDENTIALS, mode);
  const chosen = choice === "world" ? suites.ofSample("worldmap") : suites.ofFile(path);
  return chosen && suites.runningIn(mode, chosen);
}

/** Does it take both sides, built, to judge the effect? */
export const needsComparison = (effect: Effect): boolean =>
  effect.kind === "suites" || effect.kind === "all" ? effect.emit === true : effect.kind !== "none";

// --- emitted files ----------------------------------------------------------

/** Add what a difference in one file of the build output affects. */
export function planEmitted(file: string, suites: Suites, plans: Record<Mode, ModePlan>): void {
  const reason = `${file} changed`;
  // Only used to report positions, and only read by people.
  if (file.endsWith(".sk.map.json") || file === "skript-ts.capabilities.json") return;
  if (file === "example.zip" || file === "example.resourcepack.json") {
    for (const mode of MODES) plans[mode].addSuites(suites.using(PACK, mode), reason);
    return;
  }
  const match = /^([^/]+)(\.sk|\.ir\.json)$/.exec(file);
  if (match === null) {
    for (const mode of MODES) plans[mode].all.push(`${reason}, which no rule knows`);
    return;
  }
  const mode = match[2] === ".sk" ? "skript" : "engine";
  const affected = suitesOfSample(match[1] as string, suites);
  if (affected === null) plans[mode].all.push(`${reason}, which has no suite`);
  else plans[mode].addSuites(suites.runningIn(mode, affected), reason);
}

// --- the engine -------------------------------------------------------------

const tokensOf = new Map<string, string[]>();

/** Java source as tokens, without comments and white space. */
function javaTokens(source: string): string[] {
  const known = tokensOf.get(source);
  if (known !== undefined) return known;
  // Unicode escapes come first, as in javac: one may end a comment or a string.
  const text = source.replace(/\\(?:\\|u+([\da-fA-F]{4}))/g, (escape, code?: string) =>
    code === undefined ? escape : String.fromCharCode(parseInt(code, 16)),
  );
  const token =
    /\/\/[^\n\r]*|\/\*[^]*?\*\/|\s+|"""(?:\\[^]|[^\\])*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|[\w$]+|->|[^]/g;
  const tokens = (text.match(token) ?? []).filter(
    (part) => !/^\s/.test(part) && !part.startsWith("//") && !part.startsWith("/*"),
  );
  tokensOf.set(source, tokens);
  return tokens;
}

export const sameJava = (a: string, b: string): boolean =>
  javaTokens(a).join(" ") === javaTokens(b).join(" ");

/** The engine classes of one side of the change: name -> Java source. */
export type EngineSources = ReadonlyMap<string, string>;

/** A class that registers the handlers of a feature's node kinds (listed in Features.java). */
const isFeature = (name: string): boolean => /^\w+Feature$/.test(name);

/**
 * The members of the one type that a file declares; null if it declares
 * more, as others could use the second without naming the file.
 */
function membersOf(tokens: readonly string[]): string[][] | null {
  const members: string[][] = [];
  let member: string[] = [];
  let types = 0;
  let depth = 0;
  for (const token of tokens) {
    if (/^[)}\]]$/.test(token)) depth--;
    if (depth > 0) member.push(token);
    if (depth === 0 && token === "{") {
      types++;
      member = [];
    }
    if (/^[({[]$/.test(token)) depth++;
    // A block ends a member, unless it belongs to the value of a field.
    if (depth === 1 && (token === ";" || (token === "}" && valueOf(member) === null))) {
      members.push(member);
      member = [];
    }
  }
  return types === 1 ? members : null;
}

/** The value that a member of a class gives to a field; null if it is not such a field. */
function valueOf(member: readonly string[]): string | null {
  let depth = 0; // in the parentheses of an annotation or a method
  for (const [i, token] of member.entries()) {
    if (token === "(") depth++;
    if (token === ")") depth--;
    if (depth === 0 && token === "{") return null;
    if (depth === 0 && token === "=") return member.slice(i + 1).join(" ");
  }
  return null;
}

const LITERAL = String.raw`(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:- )?\d\w*(?: \. \w+)?|true|false|null)`;

/** Values that do nothing but exist: literals, collections of them and empty collections. */
const QUIET_VALUE = new RegExp(
  `^(?:${LITERAL}|(?:List|Map|Set) \\. of \\( (?:${LITERAL}(?: , ${LITERAL})* )?\\)` +
    `|new (?:(?:Concurrent|Linked|Weak)?HashMap|(?:Linked)?HashSet|Tree(?:Map|Set)|Array(?:List|Deque)) < [^()]*> \\( \\)) ;$`,
);

/** Does creating the class run code of its own, whatever the program? */
const actsAtStart = (member: readonly string[]): boolean => {
  if (member[0] === "{" || (member[0] === "static" && member[1] === "{")) return true;
  const value = valueOf(member);
  return value !== null && !QUIET_VALUE.test(value);
};

/**
 * Can code outside the class reach this member without naming the class?
 * A listener is called by the server, and a method that is not private may
 * override one that the engine calls on every feature. What is private or
 * static is only reached through the class itself or by its name.
 */
function isEntry(member: readonly string[]): boolean {
  let i = 0;
  let annotated = false;
  while (member[i] === "@") {
    const from = i;
    for (i += 2; member[i] === "."; i += 2);
    if (member.slice(from, i).join("") !== "@SuppressWarnings") annotated = true;
    if (member[i] !== "(") continue;
    let depth = 0;
    do {
      if (member[i] === "(") depth++;
      if (member[i] === ")") depth--;
    } while (++i < member.length && depth > 0);
  }
  const declared = member.slice(i);
  const head = declared.slice(
    0,
    declared.findIndex((token) => /^[({=;]$/.test(token)),
  );
  if (declared[head.length] !== "(") return annotated && !head.includes("class"); // a field or a type
  return annotated || !(head.includes("private") || head.includes("static"));
}

interface FeatureClass {
  /** The code that each node kind is registered with. */
  handlers: Map<string, string>;
  /** Everything else. */
  rest: string;
  /** Is `register` the only way into the class? */
  closed: boolean;
}

/**
 * Take `class XFeature` apart; null if it looks unfamiliar. It must be
 * alone in its file and extend Feature, at most as a Listener; creating it
 * must do nothing, and `register` nothing but `on.statement("kind", ...);`
 * and the like.
 */
function readFeature(name: string, source: string): FeatureClass | null {
  const tokens = javaTokens(source);
  const members = membersOf(tokens);
  if (members === null || members.some(actsAtStart)) return null;
  const body = tokens.indexOf("{");
  const declaration = tokens.slice(tokens.lastIndexOf(";", body) + 1, body).join(" ");
  const usual = `final class ${name} extends Feature`;
  if (declaration !== usual && declaration !== `${usual} implements Listener`) return null;
  const find = (code: string): number => {
    const wanted = javaTokens(code);
    const at = tokens.findIndex((_, i) => wanted.every((token, j) => tokens[i + j] === token));
    return at < 0 ? -1 : at + wanted.length;
  };
  const start = find("void register(Kinds on) {");
  const constructor = `${name}(Engine engine) { super(engine); }`;
  if (start < 0 || find(constructor) < 0) return null;
  const known = [javaTokens("@Override void register("), javaTokens(constructor)];
  // An annotation may also stand after a modifier, where isEntry does not look.
  const hears =
    declaration !== usual ||
    members.some(
      (member) =>
        isEntry(member) && !known.some((start) => start.every((token, j) => member[j] === token)),
    );
  const handlers = new Map<string, string>();
  let i = start;
  const next = (...wanted: string[]): boolean =>
    wanted.every((token, j) => tokens[i + j] === token) && (i += wanted.length) > 0;
  while (tokens[i] !== "}") {
    const kindOf = tokens[i + 2] ?? "";
    if (!/^(statement|expression|condition)$/.test(kindOf)) return null;
    if (!next("on", ".", kindOf, "(")) return null;
    const several = next("List", ".", "of", "(");
    const kinds: string[] = [];
    do {
      const label = tokens[i++] ?? "";
      if (!/^"[^"\\]+"$/.test(label)) return null;
      kinds.push(label.slice(1, -1));
    } while (several && next(","));
    if ((several && !next(")")) || !next(",")) return null;
    // The handler, up to the parenthesis that ends the call.
    const from = i;
    for (let depth = 0; depth >= 0; i++) {
      const token = tokens[i];
      if (token === undefined) return null;
      if (/^[({[]$/.test(token)) depth++;
      if (/^[)}\]]$/.test(token)) depth--;
    }
    const handler = tokens.slice(from, i - 1).join(" ");
    // Anything but a lambda or a method reference would run at once.
    if (!/^\([\w ,]*\) ->|^\w+ : : \w+$/.test(handler)) return null;
    const code = `${kindOf} ${handler}`;
    if (!next(";")) return null;
    for (const kind of kinds) handlers.set(kind, `${handlers.get(kind) ?? ""}\n${code}`);
  }
  const rest = [...tokens.slice(0, start), ...tokens.slice(i)].join(" ");
  return { handlers, rest, closed: !hears };
}

/** The classes whose code names `name`. Strings and comments do not count. */
const usersOf = (name: string, sources: EngineSources): string[] =>
  [...sources]
    .filter(([user, source]) => user !== name && javaTokens(source).includes(name))
    .map(([user]) => user);

/** The features listed in Features.java, and the code around them. */
function readRegistry(source: string): { names: string[]; rest: string } {
  const tokens = javaTokens(source);
  const names: string[] = [];
  const rest: string[] = [];
  let depth = 0; // Within parentheses it is an argument, not an entry.
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] as string;
    const entry = /^new (\w+Feature) \( engine \) ,$/.exec(tokens.slice(i, i + 6).join(" "));
    if (entry && depth === 0 && /^[{,]$/.test(tokens[i - 1] ?? "")) {
      names.push(entry[1] as string);
      i += 5;
      continue;
    }
    if (token === "(") depth++;
    if (token === ")") depth--;
    rest.push(token);
  }
  return { names, rest: rest.join(" ") };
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
 * The node kinds that a change to an engine class can affect, or null
 * when that cannot be told. Only code that is reached through the
 * handlers of certain kinds, and through nothing else, can be told:
 *
 * - a feature class: the kinds whose handler differs, or all its kinds
 *   when anything around the handlers does;
 * - Features.java: the kinds of the features added or removed;
 * - a class that only feature classes use: the kinds of these.
 *
 * The last two, and code around the handlers, take a feature that is only
 * reached through `register`: one that listens to events or overrides more
 * of Feature takes part in every program.
 */
export function changedKinds(
  name: string,
  base: EngineSources,
  head: EngineSources,
): string[] | null {
  const sides = [base, head];
  const kinds = new Set<string>();
  /** Does Features.java do more with this feature than list it? */
  const usedByRegistry = (feature: string): boolean =>
    sides.some((sources) =>
      readRegistry(sources.get("Features") ?? "")
        .rest.split(" ")
        .includes(feature),
    );
  /** Adds every kind of these features; false if one is reached in other ways, too. */
  const addAll = (features: Iterable<string>, to = kinds): boolean => {
    for (const feature of features) {
      if (usedByRegistry(feature)) return false;
      for (const sources of sides) {
        const source = sources.get(feature);
        if (source === undefined) continue;
        const read = readFeature(feature, source);
        if (!read?.closed) return false;
        for (const kind of read.handlers.keys()) to.add(kind);
      }
    }
    return true;
  };
  const users = new Set(sides.flatMap((sources) => usersOf(name, sources)));
  const [before, after] = sides.map((sources) => sources.get(name));
  if (name === "Features") {
    if (before === undefined || after === undefined) return null;
    const [old, now] = [readRegistry(before), readRegistry(after)];
    if (old.rest !== now.rest) return null;
    const changed = [
      ...old.names.filter((feature) => !now.names.includes(feature)),
      ...now.names.filter((feature) => !old.names.includes(feature)),
    ];
    if (!addAll(changed)) return null;
    // The order of the others is the order in which they hear of an event.
    const [was, is] = [old, now].map(({ names }) =>
      names.filter((feature) => !addAll([feature], new Set())).join(),
    );
    if (was !== is) return null;
  } else if (isFeature(name)) {
    if ([...users].some((user) => user !== "Features") || usedByRegistry(name)) return null;
    const [old, now] = [before, after].map((source) =>
      source === undefined ? null : readFeature(name, source),
    );
    if (old && now && old.rest === now.rest) {
      for (const kind of new Set([...old.handlers.keys(), ...now.handlers.keys()])) {
        if (old.handlers.get(kind) !== now.handlers.get(kind)) kinds.add(kind);
      }
    } else if (!addAll([name])) return null;
  } else {
    if (users.size === 0 || ![...users].every(isFeature)) return null;
    for (const source of [before, after]) {
      if (source !== undefined && membersOf(javaTokens(source)) === null) return null;
    }
    for (const user of users) {
      const others = sides.flatMap((sources) => usersOf(user, sources));
      if (others.some((other) => other !== "Features")) return null;
    }
    if (!addAll(users)) return null;
  }
  return [
    ...new Set([...kinds, ...[...kinds].flatMap((kind) => REWRITTEN_KINDS[kind] ?? [])]),
  ].sort();
}

/**
 * Engine classes that only serve certain features although other classes
 * than feature classes use them, with the features of a program (see
 * featuresOf) that reach them. The test pins who refers to each class; a
 * class that is not listed goes by changedKinds.
 */
export const MODULE_FEATURES: Readonly<Record<string, RegExp>> = {
  Paint: /^(paint|\w+Fill|(cuboid|cylinder|line|sphere)Shape)$/,
  "addons/Cloudflare": /^ext:cf/,
  "addons/CloudflareAddon": /^ext:cf/,
  "addons/Database": /^ext:(db|dataSource)/,
  "addons/DatabaseAddon": /^ext:(db|dataSource)/,
  "addons/Files": /^ext:(file|dir)/,
  "addons/FilesAddon": /^ext:(file|dir)/,
  "addons/HttpAddon": /^ext:(http|env$)/,
  "addons/Placeholders": /^ext:(placeholder|setPlaceholder)/,
  "addons/PlaceholdersAddon": /^ext:(placeholder|setPlaceholder)/,
  "addons/R2Signer": /^ext:cf/,
  "addons/Timers": /^ext:timer/,
  "addons/TimersAddon": /^ext:timer/,
  "addons/UrlPolicy": /^ext:http/,
  "addons/Urls": /^ext:http/,
  "addons/WebSockets": /^ext:ws/,
  "addons/WebSocketsAddon": /^ext:ws/,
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
 * Add what a change to one engine class affects. A side lacks the class
 * when the file does not exist there; `programs` maps a sample to its
 * features.
 */
export function planJava(
  name: string,
  base: EngineSources,
  head: EngineSources,
  programs: ReadonlyMap<string, ReadonlySet<string>>,
  suites: Suites,
  plan: ModePlan,
): void {
  const file = `${name}.java`;
  const [before, after] = [base.get(name), head.get(name)];
  if (before !== undefined && after !== undefined && sameJava(before, after)) return; // comments and layout
  let uses: (feature: string) => boolean;
  let what: string;
  const module = MODULE_FEATURES[name];
  if (module !== undefined) {
    uses = (feature) => module.test(feature);
    what = file;
  } else {
    const kinds = changedKinds(name, base, head);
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
export function planDependencies(
  base: string,
  head: string,
  suites: Suites,
  plans: Record<Mode, ModePlan>,
): void {
  const changed = (root: string): boolean =>
    resolvedDependencies(base, root) !== resolvedDependencies(head, root);
  // The bots.
  if (changed("mineflayer")) plans.engine.all.push("mineflayer or its dependencies changed");
  // They run and check the CLI. What it emits is compared by the unit
  // tests; the comparison here has one set of dependencies only.
  for (const root of ["tsx", "typescript"]) {
    if (!changed(root)) continue;
    for (const mode of MODES) {
      const names = suites.runningIn(mode, SMOKE_SUITES);
      plans[mode].addSuites(names, `${root} or its dependencies changed`);
    }
  }
}
