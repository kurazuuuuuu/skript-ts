// What the behavior suites say about themselves, read from their source
// (see verify-affected.ts). Nothing lists the suites here, so adding one
// needs no change to this folder.
//
// These sources come from the change that is judged, the rules from
// `main`. Within one pull request that is no way around a suite: what is
// read here of it differs only if its file or a helper of it does, and
// then the suite runs because of that. What a pull request writes there
// does count for the later ones, so a wrong `samples` line is for its
// review to find, and for the daily run, which takes every suite.
//
// This is not a parser of TypeScript (the compiler offers none to call).
// So it never takes what it cannot read for "does not use it": where the
// two differ, it asks for more suites, or throws, and then all run.
import { posix } from "node:path";

export type Mode = "skript" | "engine";

const FOLDER = "examples/behavior";
const SUFFIX = ".behavior.ts";

interface Suite {
  /**
   * The samples whose changes it has to run for: the one of its own name,
   * and those it lists besides, as in `// samples: a, b` on a line of its
   * own ("none" for a suite without any). null when it has neither, or
   * such a line that is not understood.
   */
  samples: ReadonlySet<string> | null;
  /** What it refers to with a relative path, also through helpers; see `bare`. */
  imports: ReadonlySet<string>;
  /** May it import files that `imports` does not tell? */
  unclear: boolean;
  /** Its text and that of its helpers. */
  text: string;
  /** Does it leave at once in Skript mode? */
  engineOnly: boolean;
  /** Does it look at the mode or the environment to decide what to do? */
  conditional: boolean;
}

/** A path without what an import may leave out or write in another way. */
const bare = (path: string): string => path.replace(/\.[cm]?[jt]s$/, "").replace(/\/index$/, "");

/** An import whose path is not there to read, or is a mere folder. */
const UNREADABLE_IMPORT =
  /\b(?:import|require)\s*\((?!\s*(?:"[^"\n]*"|'[^'\n]*'|`[^`$\n]*`)\s*\))|\bcreateRequire\b|\bfrom\s*["']\.\.?["']/;

const withoutCommentLines = (text: string): string => text.replace(/^\s*\/\/.*$/gm, "");

/**
 * Code without comments and strings, for what has to be certain: it may
 * lose some code as well, so what is missing says nothing.
 */
const certain = (text: string): string =>
  text
    .replace(/\/\*[^]*?\*\//g, " ")
    .replace(/\/\/.*/g, " ")
    .replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, '""');

/** The line that names samples, and everything that looks as if it was meant to. */
const samplesLine = (source: string): string | null => {
  const lines = source.match(/^[ \t]*\/[/*]+[ \t]*samples?\b[ \t]*[:=].*$/gim) ?? [];
  const names = /^\/\/ samples: ([\w-]+(?:, [\w-]+)*)$/.exec(lines[0] ?? "")?.[1];
  return lines.length === 1 && names !== undefined ? names : null;
};

/** Does a file mention samples in a way that is not understood? */
export const misspelledSamples = (source: string): boolean =>
  samplesLine(source) === null && /^[ \t]*\/[/*]+[ \t]*samples?\b[ \t]*[:=]/im.test(source);

export class Suites {
  private readonly suites = new Map<string, Suite>();

  /**
   * `files` are the files in examples/behavior with their text, by name;
   * `samples` the names of the files in examples.
   */
  constructor(files: ReadonlyMap<string, string>, samples: ReadonlySet<string>) {
    const byPath = new Map([...files].map(([file, text]) => [bare(`${FOLDER}/${file}`), text]));
    for (const [file, source] of files) {
      if (!file.endsWith(SUFFIX)) continue;
      const name = file.slice(0, -SUFFIX.length);
      // The suite and its helpers, each with what it refers to. Comments
      // count as well: one import too many does no harm.
      const own = bare(`${FOLDER}/${file}`);
      const imports = new Set<string>();
      const texts: string[] = [];
      let unclear = false;
      const pending = [source];
      for (let text = pending.pop(); text !== undefined; text = pending.pop()) {
        texts.push(text);
        const found = [...text.matchAll(/["'`](\.\.?\/[^"'`\n]*)["'`]/g)].map((match) =>
          bare(posix.join(FOLDER, match[1] as string)),
        );
        // A helper may also be named without "./", for example to join().
        for (const path of byPath.keys()) {
          if (new RegExp(`\\b${posix.basename(path)}(?:\\.[cm]?[jt]s)?["'\`]`).test(text)) {
            found.push(path);
          }
        }
        for (const path of found) {
          if (path === own || imports.has(path)) continue;
          imports.add(path);
          const helper = byPath.get(path);
          if (helper !== undefined) pending.push(helper);
          // Neither a helper that is there nor a file elsewhere.
          else if (path.includes("${") || path.startsWith(`${FOLDER}/`)) unclear = true;
        }
        if (UNREADABLE_IMPORT.test(withoutCommentLines(text))) unclear = true;
      }
      const text = texts.join("\n");
      const listed = samplesLine(source)?.split(", ") ?? [];
      const known = listed.filter((sample) => sample !== "none");
      if (samples.has(name)) known.push(name);
      const understood = !misspelledSamples(source) && known.every((sample) => samples.has(sample));
      const engineOnly = leavesInSkript(source);
      this.suites.set(name, {
        samples:
          understood && (known.length > 0 || listed.includes("none")) ? new Set(known) : null,
        imports,
        unclear,
        text,
        engineOnly,
        conditional: /\bmode\b|\bprocess\.env\b/.test(
          text.replace(engineOnly ? 't.mode !== "engine"' : "", "").replace(/\/\/.*/g, ""),
        ),
      });
    }
  }

  private select(accept: (suite: Suite, name: string) => boolean): string[] {
    return [...this.suites]
      .filter(([name, suite]) => accept(suite, name))
      .map(([name]) => name)
      .sort();
  }

  names(): string[] {
    return this.select(() => true);
  }

  /** Suites that do not say what they are about: they run for every sample. */
  undeclared(): string[] {
    return this.select((suite) => suite.samples === null);
  }

  /** The suites to run for a sample; without `undeclared`, those that name it. */
  ofSample(sample: string, undeclared = true): string[] {
    return this.select((suite) => suite.samples?.has(sample) ?? undeclared);
  }

  /** The suites that import a file, directly or through a helper. */
  importing(path: string): string[] {
    return this.select((suite) => suite.imports.has(bare(path)));
  }

  /**
   * For a change to a file in examples/behavior: the suite itself, those
   * that import it and those that may. null, for every suite, when it is
   * a helper that none is known to import.
   */
  ofFile(path: string): string[] | null {
    const importing = this.importing(path);
    const isSuite = path.endsWith(SUFFIX);
    if (!isSuite && importing.length === 0) return null;
    const own = posix.basename(path).slice(0, -SUFFIX.length);
    return this.select(
      (suite, name) => suite.unclear || importing.includes(name) || (isSuite && name === own),
    );
  }

  /** The suites whose text contains something and that do anything in this mode. */
  using(text: RegExp, mode: Mode): string[] {
    return this.select((suite) => text.test(suite.text) && this.runsIn(suite, mode));
  }

  private runsIn(suite: Suite, mode: Mode): boolean {
    return mode === "engine" || !suite.engineOnly;
  }

  /**
   * For a change to the bot library (src/behavior.ts): suites that
   * together use everything of it that any suite uses in this mode, and
   * those without a sample, which are about the library itself.
   */
  ofLibrary(library: string, mode: Mode): string[] {
    const parts = libraryParts(library);
    const may = new Map<string, ReadonlySet<string>>();
    const does = new Map<string, ReadonlySet<string>>();
    for (const [name, suite] of this.suites) {
      if (!this.runsIn(suite, mode)) continue;
      // `bot.sync()` counts when nothing decides whether it comes to
      // that; anything else that could be a use only may be one.
      const members = possibleMembers(suite.text);
      may.set(name, members === null ? new Set(["anything"]) : partsIn(parts, members));
      if (!suite.conditional) does.set(name, partsUsed(parts, certain(suite.text)));
    }
    const chosen = new Set(this.select((suite) => suite.samples?.size === 0));
    const certainly = new Set([...does.values()].flatMap((used) => [...used]));
    // What no suite uses for certain takes all that may.
    for (const [name, used] of may) {
      if (!chosen.has(name) && [...used].some((part) => !certainly.has(part))) chosen.add(name);
    }
    const open = new Set(certainly);
    const cover = (name: string): void => does.get(name)?.forEach((part) => open.delete(part));
    chosen.forEach(cover);
    // The suite that adds the most, until nothing is left.
    while (open.size > 0) {
      const gain = (name: string): number =>
        [...(does.get(name) as ReadonlySet<string>)].filter((part) => open.has(part)).length;
      const best = [...does.keys()].sort().reduce((a, b) => (gain(b) > gain(a) ? b : a));
      chosen.add(best);
      cover(best);
    }
    return [...chosen].sort();
  }
}

/**
 * Every name that code may take from an object: `bot.sync`, `bot["sync"]`,
 * `const { sync } = bot`. null when a name is computed: `bot[name]()`.
 */
function possibleMembers(text: string): string[] | null {
  const code = withoutCommentLines(text);
  if (/[\w)]\[(?!\s*["'`\d])[^\]\n]*\]!?\s*\(/.test(code)) return null;
  const names = [...code.matchAll(/(?:\.|\[\s*["'`])(\w+)/g)].map((match) => match[1] as string);
  // Braces that hold names alone, from the inside out. Object literals
  // look the same, which only adds names.
  const plain = /\{([\s\w,:.=]*)\}/g;
  for (let rest = code, next = ""; rest !== next;) {
    next = rest;
    rest = rest.replace(plain, (_, inner: string) => {
      names.push(...(inner.match(/\w+/g) ?? []));
      return inner.replace(/[^\w,]/g, " ");
    });
  }
  return names;
}

/** Is leaving in Skript mode the very first thing that the suite does? */
const leavesInSkript = (source: string): boolean =>
  /^export default defineBehavior\(async \(t\) => \{\s*if \(t\.mode !== "engine"\) return;/m.test(
    source.replace(/^\s*\/\/.*\n/gm, "").replace(/\s\/\/.*$/gm, ""),
  );

// --- src/behavior.ts --------------------------------------------------------

const LIBRARY = "src/behavior.ts";

/**
 * The files that make up the bot library: src/behavior.ts and what it
 * imports or exports again. `read` gives the text of a file, or null if
 * there is none. Throws when that cannot be told; then every suite runs.
 */
export function libraryFiles(read: (path: string) => string | null): Set<string> {
  const found = new Set<string>();
  const pending = [LIBRARY];
  for (let path = pending.pop(); path !== undefined; path = pending.pop()) {
    if (found.has(path)) continue;
    found.add(path);
    const text = withoutCommentLines(read(path) ?? "");
    if (text === "" || UNREADABLE_IMPORT.test(text)) throw new Error(`cannot read ${path}`);
    for (const [, name] of text.matchAll(/["'`](\.\.?\/[^"'`\n]*)["'`]/g)) {
      const target = bare(posix.join(posix.dirname(path), name as string));
      // An example in a comment may point anywhere.
      if (target.startsWith("../")) continue;
      const file = [`${target}.ts`, `${target}/index.ts`, target].find((at) => read(at) !== null);
      if (file === undefined) throw new Error(`${path} names ${name}, which is not there`);
      pending.push(file);
    }
  }
  return found;
}

/** The end of what the bracket at `from` opens. */
function closing(text: string, from: number): number {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    if (/[([{<]/.test(text[i] as string)) depth++;
    if (/[)\]}>]/.test(text[i] as string) && --depth === 0) return i + 1;
  }
  throw new Error(`unbalanced brackets in src/behavior.ts: ${text.slice(from, from + 40)}`);
}

interface Member {
  name: string;
  /** For a method, what it returns. */
  type: string;
}

/** Every member of an interface; throws when it has one in another form. */
function membersOf(name: string, code: string): Member[] {
  const declared = [...code.matchAll(new RegExp(`\\binterface\\s+${name}\\b([^{]*)`, "g"))];
  const only = declared[0];
  if (declared.length !== 1 || only === undefined || (only[1] as string).trim() !== "") {
    throw new Error(`src/behavior.ts does not declare ${name} in one piece`);
  }
  const from = only.index + only[0].length;
  let rest = code.slice(from + 1, closing(code, from) - 1).trim();
  const members: Member[] = [];
  while (rest !== "") {
    const head = /^(?:readonly\s+)?(\w+)\s*\??\s*/.exec(rest);
    let at = head?.[0].length ?? 0;
    for (const bracket of ["<", "("]) {
      if (rest[at] !== bracket) continue;
      at = closing(rest, at);
      at += /^\s*/.exec(rest.slice(at))?.[0].length ?? 0;
    }
    if (head === null || rest[at] !== ":") {
      throw new Error(`cannot read this in ${name}: ${rest.slice(0, 60)}`);
    }
    let end = at;
    while (end < rest.length && rest[end] !== ";") {
      end = /[([{<]/.test(rest[end] as string) ? closing(rest, end) : end + 1;
    }
    members.push({ name: head[1] as string, type: rest.slice(at + 1, end).trim() });
    rest = rest.slice(end + 1).trim();
  }
  if (members.length === 0) throw new Error(`src/behavior.ts has an empty ${name}`);
  return members;
}

/** Names in a type that have no members to look at. */
const PLAIN = new Set(["Promise", "T"]);

/**
 * What src/behavior.ts offers to suites: each method, and each part of
 * what it returns, because two methods that return the same type fill it
 * in with code of their own. Throws when there is anything in it that is
 * not understood; then every suite runs.
 */
export function libraryParts(library: string): string[][] {
  // An arrow is no bracket.
  const code = library
    .replace(/\/\*[^]*?\*\//g, " ")
    .replace(/(^|\s)\/\/.*/gm, "$1")
    .replaceAll("=>", "  ");
  const fieldsOf = (type: string, within: readonly string[]): string[] => {
    const fields = [...type.matchAll(/(\w+)\??\s*:/g)].map((match) => match[1] as string);
    for (const [other] of type.matchAll(/\b[A-Z]\w*/g)) {
      if (PLAIN.has(other) || other === "BehaviorBot" || within.includes(other)) continue;
      for (const member of membersOf(other, code)) {
        fields.push(member.name, ...fieldsOf(member.type, [...within, other]));
      }
    }
    return fields;
  };
  const parts = ["BehaviorBot", "BehaviorContext"].flatMap((given) =>
    membersOf(given, code).flatMap(({ name, type }) => [
      [name],
      ...fieldsOf(type, []).map((field) => [name, field]),
    ]),
  );
  return parts;
}

/** The parts that these words name: the method and, if any, the field. */
const partsIn = (parts: readonly string[][], words: Iterable<string>): Set<string> => {
  const named = new Set(words);
  return new Set(
    parts.filter((part) => part.every((name) => named.has(name))).map((part) => part.join(".")),
  );
};

/** The parts that code uses, as in `bot.sync()`. */
export const partsUsed = (parts: readonly string[][], code: string): Set<string> =>
  partsIn(
    parts,
    [...code.matchAll(/\.(\w+)/g)].map((match) => match[1] as string),
  );
