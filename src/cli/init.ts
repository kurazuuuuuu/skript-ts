import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

/**
 * `skript-ts init`: scaffold a minimal consuming project in an
 * (usually empty) folder — non-interactively, never overwriting
 * a file that is already there.
 *
 * The package is not published to npm (checked the registry),
 * and the current distribution form is a checkout of this
 * repository (releases ship a CLI bundle zip and the engine
 * jar, not an installable tarball; a git dependency does not
 * install cleanly today — pnpm blocks its build scripts and
 * its `dist` is only built by `prepack`). So the scaffold
 * depends on a sibling checkout, the same shape the
 * verification docs describe for a consuming project: clone
 * skript-ts next to the new project (or adjust the path),
 * build it once (`pnpm install && pnpm build` there), then
 * install here. The init output says so.
 */
export const SKRIPT_TS_DEPENDENCY = "file:../skript-ts";

/** A package.json-safe project name derived from the folder name. */
export function packageNameForDir(dir: string): string {
  const base = basename(resolve(dir))
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-");
  const trimmed = base.replace(/^[._-]+/, "").replace(/[._-]+$/, "");
  return trimmed === "" ? "skript-ts-project" : trimmed;
}

export function scaffoldPackageJson(dir: string): string {
  return `${JSON.stringify(
    {
      name: packageNameForDir(dir),
      version: "0.1.0",
      private: true,
      type: "module",
      scripts: {
        build: "skript-ts build --src src",
        watch: "skript-ts watch --src src --server-dir server",
        typecheck: "tsc --noEmit",
      },
      dependencies: {
        "skript-ts": SKRIPT_TS_DEPENDENCY,
      },
      devDependencies: {
        typescript: "^7.1.2",
      },
    },
    null,
    2,
  )}\n`;
}

export const SCAFFOLD_TSCONFIG = `{
  "compilerOptions": {
    "exactOptionalPropertyTypes": false,
    "forceConsistentCasingInFileNames": true,
    "module": "ESNext",
    "moduleResolution": "bundler",
    "noEmit": true,
    "noUncheckedIndexedAccess": true,
    "skipLibCheck": true,
    "strict": true,
    "target": "ES2022"
  },
  "include": ["src"]
}
`;

export const SCAFFOLD_GITIGNORE = `node_modules/
build/
server/
`;

export const SCAFFOLD_SAMPLE = `import { command, fmt, onJoin, player, script, send } from "skript-ts";
import type { Script } from "skript-ts";

// A minimal starting point: greet everyone who joins, and answer
// /hello. Replace this file with your own scripts (one TS file per
// emitted .sk file), then run \`npm run build\` (or pnpm build).
export const helloScript: Script = script(
  onJoin([send(player(), fmt("Welcome, ", player(), "! Try /hello."))]),
  command("hello", null, [send(player(), "Hello from TypeScript!")]),
);
`;

interface ScaffoldFile {
  rel: string;
  contents: string;
}

function scaffoldFiles(dir: string): ScaffoldFile[] {
  return [
    { rel: "package.json", contents: scaffoldPackageJson(dir) },
    { rel: "tsconfig.json", contents: SCAFFOLD_TSCONFIG },
    { rel: ".gitignore", contents: SCAFFOLD_GITIGNORE },
    { rel: "src/hello.ts", contents: SCAFFOLD_SAMPLE },
  ];
}

export interface ScaffoldResult {
  /** Absolute project directory that was scaffolded. */
  dir: string;
  /** Relative paths written (POSIX separators). */
  created: string[];
  /** Relative paths left untouched because they already existed. */
  skipped: string[];
  /**
   * When an existing package.json was left in place: the entries
   * this scaffold needs that it does not have (dependency or
   * script keys), so the next-step guidance can name them instead
   * of sending the user into a missing-script failure.
   */
  missing: string[];
}

/** The package.json entries the scaffold relies on, as "section.key" labels. */
export function missingPackageJsonEntries(contents: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(contents);
  } catch {
    return ["package.json (could not be parsed as JSON)"];
  }
  const root = (typeof parsed === "object" && parsed !== null ? parsed : {}) as Record<
    string,
    unknown
  >;
  const section = (name: string): Record<string, unknown> => {
    const value = root[name];
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  };
  const missing: string[] = [];
  // Either dependency section counts: `pnpm add -D skript-ts` puts it
  // in devDependencies, and typescript may sit in dependencies just
  // as well. Reporting those as missing would duplicate the entry.
  if (
    section("dependencies")["skript-ts"] === undefined &&
    section("devDependencies")["skript-ts"] === undefined
  )
    missing.push("dependencies.skript-ts");
  if (
    section("dependencies")["typescript"] === undefined &&
    section("devDependencies")["typescript"] === undefined
  )
    missing.push("devDependencies.typescript");
  for (const script of ["build", "watch", "typecheck"]) {
    if (section("scripts")[script] === undefined) missing.push(`scripts.${script}`);
  }
  return missing;
}

/**
 * Write the scaffold into `dir` (created when missing). A file
 * that already exists is left exactly as it is and reported in
 * `skipped`.
 */
export function scaffoldProject(dir: string): ScaffoldResult {
  const absDir = resolve(dir);
  mkdirSync(absDir, { recursive: true });
  const created: string[] = [];
  const skipped: string[] = [];
  let missing: string[] = [];
  try {
    for (const file of scaffoldFiles(absDir)) {
      const target = join(absDir, file.rel);
      if (existsSync(target)) {
        skipped.push(file.rel);
        if (file.rel === "package.json") {
          try {
            missing = missingPackageJsonEntries(readFileSync(target, "utf8"));
          } catch {
            missing = ["package.json (could not be read)"];
          }
        }
        continue;
      }
      mkdirSync(join(absDir, file.rel, ".."), { recursive: true });
      writeFileSync(target, file.contents);
      created.push(file.rel);
    }
  } catch (err) {
    // Say what was already written, so a half-scaffolded folder is
    // obvious instead of looking untouched.
    const note = created.length > 0 ? ` (already created: ${created.join(", ")})` : "";
    throw new Error(`${err instanceof Error ? err.message : String(err)}${note}`, { cause: err });
  }
  return { dir: absDir, created, skipped, missing };
}
