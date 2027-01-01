// Build docs/coverage/skript-2.17.1.json from a manual extraction
// (tools/coverage/extract.sh -> tools/coverage/raw/*.jsonl) plus the
// curated judgements in tools/coverage/judgements.json.
//
// Counting unit: one registered Skript syntax. Events are counted per
// registration (one implementation class can serve many events), every
// other category per implementation class (pattern variants of a class
// count once; the number of registered pattern entries is kept in
// `patterns`). The denominator is the union of Skript's legacy and modern
// registries. Deprecated elements stay in the denominator. Elements
// Skript reports as requiring another plugin, and elements whose origin
// is not Skript itself, are excluded and listed in `excluded`.
//
// Tiers, low to high:
// - missing: no written evidence found that it can be written (generic
//   escape hatches such as call()/defineExtension() may still emit some).
// - partial: only some forms can be written; the note says which cannot.
// - emitted: written, with golden-test evidence, but not run by a
//   behavior suite (the class occurs in a sample's emitted .sk and that
//   sample has a golden fixture, or a judgement records golden evidence).
// - executed: occurs in emitted .sk from a sample that has a Skript-mode
//   behavior suite (the sample is load-checked and deployed on a real
//   server under Skript in verify; the suite may not fire this handler
//   or branch), but no suite was found to assert this construct's result.
// - verified: in addition, a named suite asserts the construct's result;
//   `evidence` is "suite.behavior.ts:`<asserting snippet>`" (snippet, not a line number, so edits above it do not repoint it).
//   Verified is only ever granted by a judgement with evidence, and only
//   where corpus evidence ties the construct (or, for events that share
//   an implementation class, that class) to a sample of that suite.
// Judgements may always lower a tier. They may raise emitted on recorded
// golden evidence outside the corpus (EffReturn); executed is never
// granted by judgement (corpus + Skript-mode suite only); verified
// additionally requires the evidence snippet tied to the corpus.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { Suites } from "../../.github/scripts/verify-suites.js";

export const CATEGORIES = [
  "events",
  "conditions",
  "effects",
  "expressions",
  "sections-structures",
  "functions",
  "types",
] as const;
export type Category = (typeof CATEGORIES)[number];

export type Status = "verified" | "executed" | "emitted" | "partial" | "missing";

export interface CoverageEntry {
  /** Stable readable identifier. */
  id: string;
  category: Category;
  /** Fully-qualified implementation class (identifier only). */
  class: string;
  /** Registration id for events (one class can register many events). */
  registration?: string;
  /** Registered pattern entries (a count, never the pattern text). */
  patterns: number;
  status: Status;
  /** skript-ts builder name(s), when known. */
  builder?: string;
  /** Behavior suites tied to this entry (executed and above). */
  suites?: string[];

  /** "suite.behavior.ts:`<snippet>`" naming the asserting line's text (verified only). */
  evidence?: string;
  /** One-line judgement (partial: what cannot be written; doubts: why lowered). */
  note?: string;
}

export interface CoverageData {
  skriptVersion: string;
  paperVersion: string;
  countedOn: string;
  unit: string;
  entries: CoverageEntry[];
  excluded: { class: string; reason: string }[];
}

interface RegistryLine {
  category: string;
  class: string;
  id?: string;
  name?: string;
  documentationId?: string;
  bukkitEvents?: string[];
  returnType?: string;
  patternCount?: number;
  requiredPluginCount?: number;
  requiredPlugins?: string[];
  origin?: string;
  deprecated?: boolean;
}

interface CorpusLine {
  script: string;
  elements: string[];
  returnTypes: string[];
  functions: string[];
  events?: string[];
  unresolvedEvents?: string[];
}

interface Judgement {
  status?: Status;
  builder?: string;
  suites?: string[];
  evidence?: string;
  note?: string;
}

export const ROOT = join(import.meta.dirname, "../..");
const RAW = join(ROOT, "tools/coverage/raw");

function readJsonl<T>(file: string): T[] {
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as T);
}

const CATEGORY_OF: Record<string, Category> = {
  event: "events",
  "modern-event": "events",
  condition: "conditions",
  "modern-condition": "conditions",
  effect: "effects",
  "modern-effect": "effects",
  expression: "expressions",
  "modern-expression": "expressions",
  section: "sections-structures",
  "modern-section": "sections-structures",
  structure: "sections-structures",
  "modern-structure": "sections-structures",
  "structure-event": "sections-structures",
  function: "functions",
  "function-all": "functions",
  type: "types",
};

/** Package- and prefix-stripped readable label, e.g. EffGive -> "give". */
export function labelOfClass(cls: string): string {
  let simple = cls.slice(cls.lastIndexOf(".") + 1);
  if (simple.includes("$")) simple = simple.slice(simple.lastIndexOf("$") + 1);
  simple = simple.replace(
    /^(Eff|Cond|Expr|Evt|Ev|Sect|Struct|Section|Effect|Condition|Expression|Event|Simple)/,
    "",
  );
  const words = simple
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(" ")
    .filter(Boolean)
    .map((word) => word.toLowerCase());
  return words.join("-") || simple.toLowerCase();
}

function camelOf(label: string): string {
  const parts = label.split("-").filter(Boolean);
  const first = parts[0] ?? label;
  return (
    first +
    parts
      .slice(1)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join("")
  );
}

/** Exported skript-ts builder names, for candidate matching. */
function builderNames(): Set<string> {
  const names = new Set<string>();
  const files = [
    join(ROOT, "src/builder.ts"),
    join(ROOT, "src/chain.ts"),
    join(ROOT, "src/audio-api.ts"),
    ...readdirSync(join(ROOT, "src/features"), { recursive: true })
      .filter((file) => String(file).endsWith("api.ts"))
      .map((file) => join(ROOT, "src/features", String(file))),
  ];
  for (const file of files) {
    if (!existsSync(file)) continue;
    for (const match of readFileSync(file, "utf8").matchAll(/export (?:function|const) (\w+)/g)) {
      names.add(match[1] as string);
    }
  }
  return names;
}

function candidateBuilder(id: string, builders: Set<string>): string | undefined {
  const camel = camelOf(id);
  if (builders.has(camel)) return camel;
  const onForm = `on${camel.charAt(0).toUpperCase()}${camel.slice(1)}`;
  if (builders.has(onForm)) return onForm;
  return undefined;
}

function cleanRegistration(rawId: string | undefined, cls: string): string {
  const cleaned = (rawId ?? "").replace(/^\*/, "").replaceAll("_", "-");
  return cleaned !== "" ? cleaned : labelOfClass(cls);
}

const EVIDENCE_RE = /^([\w-]+)\.behavior\.ts:`(.*)`$/s;

/**
 * Syntactic shapes an asserting suite line (or its call context) can
 * take. Local helper names are not in here: whether one asserts is
 * its definition's business, not its name's, so a snippet on such a
 * call alone never vouches for a construct.
 */
export const ASSERTING_LINE =
  /waitFor|waitNew|expect|ask\(|waitMsg|expectBlock|expectHealth|waitHurt|expectGap|expectSequence|throw|waitForTitle|waitForBossBar|waitForActionBar|waitForSound|expectInventory|expectNo|until\(/;

/**
 * Whether text calls a local helper of the suite whose definition
 * throws — an asserting helper, whatever it is called. A helper that
 * only inputs (chats, runs a command) never throws, so its call
 * vouches for nothing. The definition looked at ends at its closing
 * brace, or at its semicolon for a one-line expression body.
 */
function callsAssertingHelper(text: string, suiteText: string): boolean {
  for (const call of text.matchAll(/\b([A-Za-z_$][\w$]*)\(/g)) {
    const name = call[1] as string;
    let at = suiteText.indexOf(`const ${name} =`);
    if (at < 0) at = suiteText.indexOf(`function ${name}(`);
    if (at < 0) continue;
    const rest = suiteText.slice(at);
    // The definition ends at its closing brace, or — for a one-line
    // expression body — at its semicolon, whichever the definition
    // has. Code after it is not part of the definition.
    let end = Math.min(1500, rest.length);
    const brace = rest.indexOf("{");
    const semi = rest.indexOf(";");
    if (semi > 0 && (brace < 0 || semi < brace)) {
      end = Math.min(end, semi + 1);
    } else if (brace >= 0) {
      // Count braces outside strings and comments: an apostrophe in a
      // comment must not start a "string" that swallows the close.
      let depth = 0;
      let quote = "";
      let lineComment = false;
      let blockComment = false;
      for (let i = brace; i < rest.length; i++) {
        const ch = rest[i] as string;
        const next = rest[i + 1] ?? "";
        if (quote) {
          if (ch === "\\") i++;
          else if (ch === quote) quote = "";
          continue;
        }
        if (blockComment) {
          if (ch === "*" && next === "/") {
            blockComment = false;
            i++;
          }
          continue;
        }
        if (lineComment) {
          if (ch === "\n") lineComment = false;
          continue;
        }
        if (ch === "/" && next === "/") {
          lineComment = true;
          i++;
        } else if (ch === "/" && next === "*") {
          blockComment = true;
          i++;
        } else if (ch === '"' || ch === "'" || ch === "`") quote = ch;
        else if (ch === "{") depth++;
        else if (ch === "}" && --depth === 0) {
          end = Math.min(end, i + 1);
          break;
        }
      }
    }
    // Comments are not code: a "throw" mentioned in one is not a throw.
    if (
      /\bthrow\b/.test(
        rest
          .slice(0, end)
          .replace(/\/\/[^\n]*/g, "")
          .replace(/\/\*[\s\S]*?\*\//g, ""),
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Whether an evidence reference ("suite.behavior.ts:`<snippet>`") names a
 * suite whose text contains that snippet on (or next to) an asserting line.
 * Snippets rather than line numbers, so adding lines above an assertion in
 * a suite does not silently repoint the evidence at unrelated code.
 */
export function evidenceFound(evidence: string, suiteText: string): boolean {
  const match = EVIDENCE_RE.exec(evidence);
  if (match === null) return false;
  const snippet = (match[2] as string).replaceAll("`", "");
  const lines = suiteText.split("\n").map((line) => line.replaceAll("`", ""));
  const at = lines.findIndex(
    (line) => !line.trimStart().startsWith("//") && line.includes(snippet),
  );
  if (at < 0) return false;
  // The asserting token must belong to the same statement: walk up from
  // the snippet line to the statement start (the previous line ending
  // with ";" or "}"), so nearby unrelated assertions — or one across a
  // block boundary — do not vouch for it.
  let start = at;
  while (start > 0) {
    const prev = lines[start - 1] as string;
    if (prev.trimStart().startsWith("//")) {
      start--;
      continue;
    }
    if (prev.trimEnd().endsWith(";") || prev.trimEnd().endsWith("}")) break;
    start--;
  }
  const end = (lines[at] as string).trimEnd().endsWith(";") ? at + 1 : at + 2;
  const windowText = lines.slice(start, end).join("\n");
  if (ASSERTING_LINE.test(windowText) || callsAssertingHelper(windowText, suiteText)) return true;
  // A quoted expected-value line (an entry of an asserted table) counts
  // only through its table: the named table it sits in must be used at
  // an asserting call somewhere in the suite. A quoted line in a table
  // nobody asserts on (an input-command list, say) proves nothing.
  if (!(lines[at] as string).trimStart().startsWith('"')) return false;
  let name: string | undefined;
  let declAt = -1;
  for (let i = at; i >= 0 && i >= at - 60; i--) {
    const decl = /^\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\b[^=]*=\s*\[/.exec(lines[i] as string);
    if (decl) {
      name = decl[1];
      declAt = i;
      break;
    }
    if ((lines[i] as string).trimEnd().endsWith(";")) break;
  }
  if (name === undefined) return false;
  const word = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
  return lines.some((line, i) => {
    // A use is a later line naming the table; the declaration line
    // itself (and whatever assertion happens to precede it) is not.
    if (i <= declAt || i === at || !word.test(line)) return false;
    const near = lines.slice(Math.max(0, i - 1), i + 4).join("\n");
    return ASSERTING_LINE.test(near) || callsAssertingHelper(near, suiteText);
  });
}

interface Internal extends CoverageEntry {
  rawIds: Set<string>;
  legacyPatterns: number;
  modernPatterns: number;
  judgementKey: string;
  requiredExternal: Set<string>;
}

/** Plugin names that are the server platform itself, not another plugin. */
const PLATFORM_PLUGINS = new Set(["paper", "spigot", "bukkit", "minecraft", "skript"]);

/** The extraction date recorded by extract.sh, or today when absent. */
function readCountedOn(): string {
  const file = join(RAW, "extracted-on.txt");
  if (existsSync(file)) {
    const text = readFileSync(file, "utf8").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  }
  return new Date().toISOString().slice(0, 10);
}

export function buildCoverage(): CoverageData {
  const registry = readJsonl<RegistryLine>(join(RAW, "registry.jsonl"));
  const corpus = readJsonl<CorpusLine>(join(RAW, "corpus.jsonl"));
  const judgements = JSON.parse(
    readFileSync(join(ROOT, "tools/coverage/judgements.json"), "utf8"),
  ) as Record<string, Judgement>;

  const behaviorDir = join(ROOT, "examples/behavior");
  const suiteFiles = new Map<string, string>();
  for (const name of readdirSync(behaviorDir)) {
    try {
      suiteFiles.set(name, readFileSync(join(behaviorDir, name), "utf8"));
    } catch {
      // not a readable file (a subdirectory): the Suites class skips it
    }
  }
  const sampleNames = new Set(
    readdirSync(join(ROOT, "examples"))
      .filter((name) => name.endsWith(".ts"))
      .map((name) => name.slice(0, -".ts".length)),
  );
  const suites = new Suites(suiteFiles, sampleNames);
  const suiteNames = new Set(suites.names());
  const suiteTexts = new Map<string, string>();
  for (const suite of suiteNames) {
    suiteTexts.set(
      suite,
      readFileSync(join(ROOT, "examples/behavior", `${suite}.behavior.ts`), "utf8"),
    );
  }
  // Suites that run under Skript (the Suites class's own mode rule), so
  // they cannot back executed/verified from an engine-only suite.
  const skriptSuites = new Set(suites.runningIn("skript", suites.names()));

  const inSample = new Map<string, Set<string>>();
  const typeInSample = new Map<string, Set<string>>();
  const fnInSample = new Map<string, Set<string>>();
  const eventInSample = new Map<string, Set<string>>();
  const unresolvedClassInSample = new Map<string, Set<string>>();
  const add = (map: Map<string, Set<string>>, key: string, value: string) => {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key)?.add(value);
  };
  for (const line of corpus) {
    const sample = line.script.replace(/\.sk$/, "");
    for (const cls of line.elements) add(inSample, cls, sample);
    for (const rt of line.returnTypes) add(typeInSample, rt, sample);
    for (const fn of line.functions) add(fnInSample, fn, sample);
    for (const ev of line.events ?? []) add(eventInSample, ev, sample);
    for (const ev of line.unresolvedEvents ?? []) {
      add(unresolvedClassInSample, ev.split("|")[0] as string, sample);
    }
  }

  const suitesForSamples = (samples: Iterable<string>): string[] => {
    const chosen = new Set<string>();
    for (const sample of samples) {
      for (const suite of suites.ofSample(sample, false)) {
        if (skriptSuites.has(suite)) chosen.add(suite);
      }
    }
    return [...chosen].sort();
  };
  const hasGoldenFixture = (sample: string) =>
    existsSync(join(ROOT, "tests/fixtures", `${sample}.sk`));

  const builders = builderNames();
  const excluded: CoverageData["excluded"] = [];
  const byKey = new Map<string, Internal>();

  const groupOf = (line: RegistryLine, category: Category): string => {
    if (category === "events") {
      // Legacy and modern ids for one registration differ only by the
      // leading documentation marker; join on class + cleaned id.
      const cleaned = (line.id ?? "").replace(/^\*/, "");
      return cleaned !== ""
        ? `${line.class}#${cleaned}`
        : `${line.class}|${line.name ?? ""}|${(line.bukkitEvents ?? []).join(",")}`;
    }
    if (category === "functions") {
      // Legacy and modern registries name the same function by id; one
      // implementation class can also serve several function names.
      return `functions:${line.id ?? ""}`;
    }
    return `${category}:${line.class}`;
  };

  for (const line of registry) {
    const category = CATEGORY_OF[line.category];
    if (category === undefined) continue;
    if (line.category === "structure-event") continue;
    if (line.origin !== undefined && line.origin !== "" && line.origin !== "Skript") {
      excluded.push({ class: line.class, reason: `origin ${line.origin}` });
      continue;
    }
    const modern = line.category.startsWith("modern-");
    const key = groupOf(line, category);
    let entry = byKey.get(key);
    if (entry === undefined) {
      const registration =
        category === "events" ? cleanRegistration(line.id, line.class) : undefined;
      entry = {
        id:
          category === "types" || category === "functions"
            ? (line.id ?? labelOfClass(line.class))
            : (registration ?? labelOfClass(line.class)),
        category,
        class: line.class,
        ...(registration !== undefined ? { registration } : {}),
        patterns: 0,
        status: "missing",
        rawIds: new Set(),
        legacyPatterns: 0,
        modernPatterns: 0,
        requiredExternal: new Set(),
        judgementKey:
          category === "events"
            ? `${line.class}#${line.id ?? ""}`
            : category === "functions"
              ? (line.id ?? "")
              : line.class,
        ...(line.deprecated === true ? { note: "deprecated implementation class" } : {}),
      };
      byKey.set(key, entry);
    }
    if (line.id !== undefined && line.id !== "") entry.rawIds.add(line.id);
    if (modern) entry.modernPatterns += line.patternCount ?? 0;
    else entry.legacyPatterns += line.patternCount ?? 0;
    // Skript also records platform/version requirements (Paper,
    // Minecraft) in this field; only a non-platform plugin requirement
    // excludes the entry, and only after grouping (either registry may
    // flag it).
    const required = line.requiredPlugins;
    const external =
      required === undefined
        ? (line.requiredPluginCount ?? 0) > 0
          ? ["(unknown plugin)"]
          : []
        : required.filter((name) => {
            const lower = name.toLowerCase();
            // Skript also records platform/version requirements here
            // ("Minecraft 1.21.5+", "1.13 or newer"); those are satisfied
            // by the verified Paper/Minecraft pair, not other plugins.
            return (
              !PLATFORM_PLUGINS.has(lower) &&
              !lower.includes("minecraft") &&
              !/^[\d(]/.test(name.trim())
            );
          });
    for (const name of external) entry.requiredExternal.add(name);
  }

  // An effect class that is also registered as a section counts once.
  for (const entry of [...byKey.values()]) {
    if (entry.category !== "effects") continue;
    const section = byKey.get(`sections-structures:${entry.class}`);
    if (section !== undefined) {
      section.legacyPatterns += entry.legacyPatterns;
      section.modernPatterns += entry.modernPatterns;
      byKey.delete(`effects:${entry.class}`);
    }
  }

  const internals: Internal[] = [];
  for (const entry of byKey.values()) {
    const flagged = entry.requiredExternal.size > 0;
    entry.patterns = Math.max(entry.legacyPatterns, entry.modernPatterns);
    if (flagged) {
      excluded.push({
        class:
          entry.category === "events" ? `${entry.class}#${entry.registration ?? ""}` : entry.class,
        reason: `requires another plugin (${[...entry.requiredExternal].sort().join(", ")})`,
      });
      continue;
    }
    internals.push(entry);
  }

  // Corpus event keys carry legacy registration ids.
  const samplesForEntry = (entry: Internal): Set<string> => {
    if (entry.category === "events") {
      const samples = new Set<string>();
      for (const rawId of entry.rawIds) {
        for (const sample of eventInSample.get(`${entry.class}#${rawId}`) ?? []) {
          samples.add(sample);
        }
      }
      return samples;
    }
    if (entry.category === "types") return typeInSample.get(entry.class) ?? new Set();
    if (entry.category === "functions") return fnInSample.get(entry.id) ?? new Set();
    return inSample.get(entry.class) ?? new Set();
  };

  const verifiedErrors: string[] = [];
  const usedJudgementKeys = new Set<string>();
  for (const entry of internals) {
    const judgement = judgements[entry.judgementKey];
    if (judgement !== undefined) usedJudgementKeys.add(entry.judgementKey);
    const evSamples = samplesForEntry(entry);
    const corpusSuites = suitesForSamples(evSamples);
    const golden = [...evSamples].some((sample) => hasGoldenFixture(sample));

    let status: Status = "missing";
    if (corpusSuites.length > 0) status = "executed";
    else if (golden) status = "emitted";

    let suites = corpusSuites;
    if (judgement?.status !== undefined) {
      status = judgement.status;
      if (judgement.suites !== undefined) {
        suites = [...new Set([...suites, ...judgement.suites])].sort();
      }
    }

    if (status === "verified") {
      const fail = (message: string) => {
        verifiedErrors.push(`${entry.judgementKey}: ${message}`);
        status = corpusSuites.length > 0 ? "executed" : "emitted";
      };
      const evidence = judgement?.evidence;
      const match = evidence === undefined ? null : EVIDENCE_RE.exec(evidence);
      if (match === null) {
        fail('verified needs evidence "suite.behavior.ts:`<asserting snippet>`"');
      } else {
        const [, suite, snippet] = match as unknown as [string, string, string];
        const classSamples =
          entry.category === "events"
            ? (unresolvedClassInSample.get(entry.class) ?? new Set())
            : evSamples;
        const tied =
          suitesForSamples(evSamples).includes(suite) ||
          suitesForSamples(classSamples).includes(suite);
        if (!suiteNames.has(suite)) {
          fail(`evidence suite ${suite} does not exist`);
        } else if (!skriptSuites.has(suite)) {
          fail(`evidence suite ${suite} does not run under Skript`);
        } else if (snippet.trim().length < 12) {
          fail(`evidence snippet too generic to name an asserting line in ${suite}: ${snippet}`);
        } else if (!evidenceFound(evidence as string, suiteTexts.get(suite) ?? "")) {
          fail(`evidence snippet not found as an asserting line in ${suite}: ${snippet}`);
        } else if (!tied) {
          fail(`evidence suite ${suite} is not tied to this construct in the corpus`);
        } else {
          if (!suites.includes(suite)) suites = [...suites, suite].sort();
          entry.evidence = evidence;
        }
      }
    }

    entry.status = status;
    if (status === "verified" || status === "executed") {
      entry.suites = suites;
    }
    const builder = judgement?.builder ?? candidateBuilder(entry.id, builders);
    if (builder !== undefined && status !== "missing") entry.builder = builder;
    if (judgement?.note !== undefined) {
      entry.note = entry.note === undefined ? judgement.note : `${entry.note}; ${judgement.note}`;
    }
  }

  const order = new Map(CATEGORIES.map((category, index) => [category, index]));
  const entries = internals
    .map(
      ({
        rawIds: _rawIds,
        legacyPatterns: _l,
        modernPatterns: _m,
        judgementKey: _j,
        requiredExternal: _r,
        ...entry
      }) => entry,
    )
    .sort(
      (a, b) =>
        (order.get(a.category) ?? 0) - (order.get(b.category) ?? 0) ||
        a.id.localeCompare(b.id) ||
        a.class.localeCompare(b.class) ||
        (a.registration ?? "").localeCompare(b.registration ?? ""),
    );

  for (const key of Object.keys(judgements)) {
    if (!usedJudgementKeys.has(key)) {
      verifiedErrors.push(`${key}: judgement key matches no registered entry`);
    }
  }
  if (verifiedErrors.length > 0) {
    throw new Error(`verified judgements without corpus evidence:\n${verifiedErrors.join("\n")}`);
  }

  const seenExcluded = new Set<string>();
  const dedupedExcluded = excluded.filter((entry) => {
    const key = `${entry.class}|${entry.reason}`;
    if (seenExcluded.has(key)) return false;
    seenExcluded.add(key);
    return true;
  });

  return {
    skriptVersion: "2.17.1",
    paperVersion: "1.21.11",
    countedOn: readCountedOn(),
    unit: "one registered Skript syntax: events per registration (one class can register many events), other categories per implementation class; pattern variants count once. Denominator is the union of Skript's legacy and modern registries. Deprecated elements are included. Elements requiring another plugin and non-Skript origins are excluded.",
    entries,
    excluded: dedupedExcluded.sort((a, b) => a.class.localeCompare(b.class)),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] as string).href) {
  const data = buildCoverage();
  const out = join(ROOT, "docs/coverage/skript-2.17.1.json");
  mkdirSync(join(ROOT, "docs/coverage"), { recursive: true });
  writeFileSync(out, JSON.stringify(data, null, 2) + "\n");
  const counts = CATEGORIES.map((category) => {
    const inCategory = data.entries.filter((entry) => entry.category === category);
    return `${category}: ${inCategory.length}`;
  });
  console.log(`wrote ${out}\n${counts.join("\n")}\nexcluded: ${data.excluded.length}`);
}
