// What the behavior suites say about themselves, read from their source
// (see verify-affected.ts). Nothing lists the suites here, so adding one
// needs no change to this folder.
//
// These sources come from the change that is judged, the rules from
// `main`. A change cannot take a suite out of its own run by that: what
// is read here of a suite differs only if its file or a helper of it
// does, and then the suite runs because of that.
import { posix } from "node:path";

export type Mode = "skript" | "engine";

const FOLDER = "examples/behavior";
const SUFFIX = ".behavior.ts";

interface Suite {
  /**
   * The samples whose changes it has to run for: the one of its own name,
   * and those it lists besides, as in `// samples: a, b` on a line of its
   * own ("none" for a suite without any). null when it has neither.
   */
  samples: ReadonlySet<string> | null;
  /** Everything it imports with a relative path, also through helpers. */
  imports: ReadonlySet<string>;
  /** Its code and that of its helpers, without comments. */
  code: string;
  /** Does it leave at once in Skript mode? */
  engineOnly: boolean;
}

/** `//` within a string, as in a URL, has no space before it. */
const withoutComments = (source: string): string =>
  source.replace(/\/\*[^]*?\*\//g, "").replace(/(^|\s)\/\/.*/gm, "$1");

/** The files that a file of the folder imports, as paths in the repository. */
const importsOf = (source: string): string[] =>
  [...source.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["'](\.\.?\/[^"']+)["']/g)].map((match) =>
    posix.join(FOLDER, match[1] as string).replace(/\.js$/, ".ts"),
  );

export class Suites {
  private readonly suites = new Map<string, Suite>();

  /**
   * `files` are the files in examples/behavior with their text, by name;
   * `samples` the names of the files in examples.
   */
  constructor(files: ReadonlyMap<string, string>, samples: ReadonlySet<string>) {
    for (const [file, source] of files) {
      if (!file.endsWith(SUFFIX)) continue;
      const name = file.slice(0, -SUFFIX.length);
      // The suite and its helpers, each with what it imports.
      const imports = new Set<string>();
      const code: string[] = [];
      const pending = [source];
      for (let text = pending.pop(); text !== undefined; text = pending.pop()) {
        const bare = withoutComments(text);
        code.push(bare);
        for (const path of importsOf(bare)) {
          if (imports.has(path)) continue;
          imports.add(path);
          const helper = posix.dirname(path) === FOLDER ? files.get(posix.basename(path)) : null;
          if (helper != null) pending.push(helper);
        }
      }
      const listed = /^\/\/ samples: (.+)$/m.exec(source)?.[1];
      const known = (listed ?? "").split(/,\s*/).filter((sample) => samples.has(sample));
      if (samples.has(name)) known.push(name);
      this.suites.set(name, {
        samples: known.length > 0 || listed === "none" ? new Set(known) : null,
        imports,
        code: code.join("\n"),
        engineOnly: /^ {2}if \(t\.mode !== "engine"\) return;/m.test(withoutComments(source)),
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
    return this.select((suite) => suite.imports.has(path));
  }

  /** The suites whose code contains a text and that do something in this mode. */
  using(text: RegExp, mode: Mode): string[] {
    return this.select((suite) => text.test(suite.code) && this.runsIn(suite, mode));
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
    const uses = new Map<string, ReadonlySet<string>>();
    for (const [name, suite] of this.suites) {
      if (this.runsIn(suite, mode)) uses.set(name, partsUsed(parts, suite.code));
    }
    const chosen = this.select((suite) => suite.samples?.size === 0);
    const open = new Set([...uses.values()].flatMap((used) => [...used]));
    const cover = (name: string): void => uses.get(name)?.forEach((part) => open.delete(part));
    chosen.forEach(cover);
    // The suite that adds the most, until nothing is left.
    while (open.size > 0) {
      const gain = (name: string): number =>
        [...(uses.get(name) as ReadonlySet<string>)].filter((part) => open.has(part)).length;
      const best = [...uses.keys()].sort().reduce((a, b) => (gain(b) > gain(a) ? b : a));
      chosen.push(best);
      cover(best);
    }
    return chosen.sort();
  }
}

/**
 * What src/behavior.ts offers to suites: each method, and each part of
 * what it returns, because two methods that return the same type fill it
 * in with code of their own. Throws when the file does not look as
 * expected; then every suite runs.
 */
export function libraryParts(library: string): string[][] {
  const interfaces = new Map(
    [...library.matchAll(/^export interface (\w+)[^{\n]* \{\n([^]*?)^\}/gm)].map((match) => [
      match[1] as string,
      (match[2] as string).replace(/\/\*\*[^]*?\*\/|\/\/.*/g, ""),
    ]),
  );
  const membersOf = (body: string): { name: string; type: string }[] =>
    [...body.matchAll(/^ {2}(?:readonly )?(\w+)(?:<[^(]*>)?(?:\([^]*?\))?: ([^]*?);$/gm)].map(
      (match) => ({ name: match[1] as string, type: match[2] as string }),
    );
  const parts: string[][] = [];
  for (const given of ["BehaviorBot", "BehaviorContext"]) {
    const members = membersOf(interfaces.get(given) ?? "");
    if (members.length === 0) throw new Error(`src/behavior.ts has no readable ${given}`);
    for (const { name, type } of members) {
      parts.push([name]);
      const fields = [...type.matchAll(/(\w+): /g)].map((match) => match[1] as string);
      for (const [other, body] of interfaces) {
        if (other === "BehaviorBot" || !new RegExp(`\\b${other}\\b`).test(type)) continue;
        fields.push(...membersOf(body).map((member) => member.name));
      }
      parts.push(...fields.map((field) => [name, field]));
    }
  }
  return parts;
}

/** As far as the text of the code tells: it names the method and the part. */
export const partsUsed = (parts: readonly string[][], code: string): Set<string> => {
  const named = new Set([...code.matchAll(/\.(\w+)/g)].map((match) => match[1] as string));
  return new Set(
    parts.filter((part) => part.every((name) => named.has(name))).map((part) => part.join(".")),
  );
};
