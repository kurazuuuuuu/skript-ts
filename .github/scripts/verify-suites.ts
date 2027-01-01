// What the behavior suites say about themselves, read from their source
// (see verify-affected.ts). Nothing lists the suites here, so adding one
// needs no change to this folder.
//
// These sources come from the change that is judged, the rules from
// `main`. Within one pull request that is no way around a suite: what is
// read here of it differs only if its file or a helper of it does, and
// then the suite runs because of that, at least in the engine. What a pull request writes there
// does count for the later ones, so a wrong `samples` line is for its
// review to find, and for the daily run, which takes every suite.
//
// This is not a parser of TypeScript (the compiler offers none to call).
// So it never takes what it cannot read for "has nothing to do with it":
// it asks for more suites then, or throws, and all run.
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
}

/** A path without what an import may leave out or write in another way. */
const bare = (path: string): string => path.replace(/\.[cm]?[jt]s$/, "").replace(/\/index$/, "");

/** What needs no following: the library, and a file with an ending that is not one of code. */
const elsewhere = /^src(?:\/|$)|\.\w+$/;

/** An import whose path is not there to read, or is a mere folder. */
const UNREADABLE_IMPORT =
  /\b(?:import|require)\s*\((?!\s*(?:"[^"\n]*"|'[^'\n]*'|`[^`$\n]*`)\s*\))|\bcreateRequire\b|\bfrom\s*["']\.\.?["']/;

const withoutCommentLines = (text: string): string => text.replace(/^\s*\/\/.*$/gm, "");

/** The line that names samples, and everything that looks as if it was meant to. */
const samplesLine = (source: string): string | null => {
  const lines = source.match(/^[ \t]*\/[/*]+[ \t]*samples?\b[ \t]*[:=：].*$/gim) ?? [];
  const names = /^\/\/ samples: ([\w-]+(?:, [\w-]+)*)$/.exec(lines[0] ?? "")?.[1];
  return lines.length === 1 && names !== undefined ? names : null;
};

/** Does a file mention samples in a way that is not understood? */
export const misspelledSamples = (source: string): boolean =>
  samplesLine(source) === null && /^[ \t]*\/[/*]+[ \t]*samples?\b[ \t]*[:=：]/im.test(source);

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
          else if (path.includes("${") || path.startsWith(`${FOLDER}/`)) unclear = true;
          // Code elsewhere is not followed. The library and the samples are
          // judged by what they do to the output; other files are no code.
          else if (!elsewhere.test(path) && !samples.has(path.replace(/^examples\//, "")))
            unclear = true;
        }
        if (UNREADABLE_IMPORT.test(withoutCommentLines(text))) unclear = true;
      }
      const text = texts.join("\n");
      const listed = samplesLine(source)?.split(", ") ?? [];
      const known = listed.filter((sample) => sample !== "none");
      if (samples.has(name)) known.push(name);
      const understood = !misspelledSamples(source) && known.every((sample) => samples.has(sample));
      this.suites.set(name, {
        samples:
          understood && (known.length > 0 || listed.includes("none")) ? new Set(known) : null,
        imports,
        unclear,
        text,
        engineOnly: leavesInSkript(source),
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

  /** Those of these suites that do anything in this mode. */
  runningIn(mode: Mode, names: readonly string[]): string[] {
    return names.filter((name) => mode === "engine" || this.suites.get(name)?.engineOnly !== true);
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

  /**
   * The suites that do anything in this mode and whose text contains
   * something, or that may take it from a file that cannot be told.
   */
  using(text: RegExp, mode: Mode): string[] {
    return this.runningIn(
      mode,
      this.select((suite) => suite.unclear || text.test(suite.text)),
    );
  }
}

const withoutComments = (source: string): string =>
  source.replace(
    /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[^]|[^`\\])*`)|\/\/.*|\/\*[^]*?\*\//g,
    (_, string?: string) => string ?? "",
  );

/** Is leaving in Skript mode the very first thing that the suite does? */
const leavesInSkript = (source: string): boolean =>
  /^export default defineBehavior\(async \(t\) => \{\s*if \(t\.mode !== "engine"\) return;/m.test(
    withoutComments(source),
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
