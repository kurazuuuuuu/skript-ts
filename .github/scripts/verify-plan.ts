// Decide what the server-backed verification has to run (the Plan job
// in verify.yml, and .githooks/gate.sh).
//
// Writes `plan` to $GITHUB_OUTPUT: a JSON array with one
// {"mode", "suites"} per mode to run, where suites is the argument for
// `verify --suites` ("all", or names, or "" for a load check alone).
//
// On a pull request HEAD is GitHub's merge commit, so HEAD^1..HEAD is
// exactly what merging would change; verify-affected.ts says what that
// can affect. The daily run covers everything, and is skipped when the
// last daily run that passed was on the same commit. Any other run
// covers everything, and so does one that cannot be planned.
import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import {
  chosenSuites,
  effectOfPath,
  ENGINE_SOURCES,
  featuresOf,
  MODES,
  ModePlan,
  needsComparison,
  planDependencies,
  planEmitted,
  planJava,
  type EngineSources,
  type Mode,
} from "./verify-affected.ts";
import { libraryFiles, Suites } from "./verify-suites.ts";

type Plans = Record<Mode, ModePlan>;

const git = (...args: string[]): string =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 });

/** The engine classes of a checkout, those in a subfolder as "api/Call". */
const engineSources = (tree: string): EngineSources =>
  new Map(
    readdirSync(join(tree, ENGINE_SOURCES), { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".java"))
      .map((file) => [
        file.slice(0, -".java".length).replaceAll("\\", "/"),
        readFileSync(join(tree, ENGINE_SOURCES, file), "utf8"),
      ]),
  );

/** Build examples/ of a checkout and return the emitted files. */
function emit(tree: string, out: string): Map<string, Buffer> {
  const build = spawnSync(
    process.execPath,
    ["bin/skript-ts.mjs", "build", "--src", "examples", "--out", out],
    { cwd: tree, encoding: "utf8", maxBuffer: 1 << 28 },
  );
  if (build.status !== 0) {
    throw new Error(`the build of ${tree} failed\n${build.stdout}${build.stderr}`);
  }
  return new Map(
    readdirSync(out, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((file) => [relative(out, file).replaceAll("\\", "/"), readFileSync(file)]),
  );
}

/** The suites of this checkout. */
function readSuites(): Suites {
  const sources = (folder: string): string[] =>
    readdirSync(folder).filter((name) => name.endsWith(".ts"));
  const folder = "examples/behavior";
  return new Suites(
    new Map(sources(folder).map((name) => [name, readFileSync(join(folder, name), "utf8")])),
    new Set(sources("examples").map((name) => name.slice(0, -".ts".length))),
  );
}

/** Judge the changes that need both sides at hand. */
function compare(
  effects: Map<string, ReturnType<typeof effectOfPath>>,
  suites: Suites,
  plans: Plans,
): void {
  const temp = mkdtempSync(join(tmpdir(), "verify-plan-"));
  const baseTree = join(temp, "base");
  git("worktree", "add", "-q", "--detach", baseTree, "HEAD^1");
  try {
    if ([...effects.values()].some((effect) => effect.kind === "dependencies")) {
      const lock = (tree: string): string => readFileSync(join(tree, "pnpm-lock.yaml"), "utf8");
      planDependencies(lock(baseTree), lock("."), suites, plans);
    }
    // Both sides are built with the dependencies of this checkout.
    symlinkSync(join(process.cwd(), "node_modules"), join(baseTree, "node_modules"));
    const base = emit(baseTree, join(temp, "out-base"));
    const head = emit(process.cwd(), join(temp, "out-head"));
    for (const file of [...new Set([...base.keys(), ...head.keys()])].sort()) {
      const [before, after] = [base.get(file), head.get(file)];
      if (before !== undefined && after !== undefined && before.equals(after)) continue;
      planEmitted(file, suites, plans);
    }
    const programs = new Map(
      [...head]
        .filter(([file]) => file.endsWith(".ir.json"))
        .map(([file, text]) => [
          file.slice(0, -".ir.json".length),
          featuresOf(JSON.parse(text.toString("utf8"))),
        ]),
    );
    const [engineBase, engineHead] = [engineSources(baseTree), engineSources(".")];
    for (const effect of effects.values()) {
      if (effect.kind !== "java") continue;
      planJava(effect.name, engineBase, engineHead, programs, suites, plans.engine);
    }
  } finally {
    git("worktree", "remove", "--force", baseTree);
    rmSync(temp, { recursive: true, force: true });
  }
}

function planPullRequest(plans: Plans): void {
  // --no-renames lists a moved file under both its old and new path.
  const paths = git("diff", "-z", "--name-only", "--no-renames", "HEAD^1", "HEAD")
    .split("\0")
    .filter((path) => path !== "");
  const ofLibrary = libraryFiles((path) =>
    statSync(path, { throwIfNoEntry: false })?.isFile() ? readFileSync(path, "utf8") : null,
  );
  const effects = new Map(paths.map((path) => [path, effectOfPath(path, ofLibrary)]));
  const suites = readSuites();
  const existing = suites.names();
  for (const [path, effect] of effects) {
    console.log(`changed: ${path} (${effect.kind})`);
    if (effect.kind === "all") {
      for (const mode of effect.modes) plans[mode].all.push(`${path} changed`);
    } else if (effect.kind === "suites") {
      for (const mode of effect.modes) {
        const chosen = chosenSuites(path, effect.suites, mode, suites);
        if (chosen === null) {
          plans[mode].all.push(`${path} changed, which no suite is known to import`);
          continue;
        }
        // A suite that was removed cannot run.
        const names = chosen.filter((name) => existing.includes(name));
        if (names.length > 0) plans[mode].addSuites(names, `${path} changed`);
      }
    }
  }
  const undecided = [...effects.values()].some(needsComparison);
  if (undecided && MODES.some((mode) => plans[mode].all.length === 0))
    compare(effects, suites, plans);
}

/** Compared by commit, not by age: a delayed or dropped daily run must not let a commit slip through. */
function verifiedToday(): boolean {
  // Each Paper has daily runs of its own.
  const workflow = process.env.PAPER === "newer" ? "verify-newer.yml" : "verify.yml";
  const args = ["run", "list", "--workflow", workflow, "--event", "schedule"];
  const query = ["--status", "success", "--limit", "1", "--json", "headSha"];
  const verified = execFileSync("gh", [...args, ...query, "--jq", '.[0].headSha // ""'], {
    encoding: "utf8",
  }).trim();
  console.log(`last verified: ${verified || "unknown"}`);
  return verified === git("rev-parse", "HEAD").trim();
}

const plans: Plans = { skript: new ModePlan(), engine: new ModePlan() };
const event = process.env.GITHUB_EVENT_NAME ?? "";
try {
  if (event === "pull_request") {
    planPullRequest(plans);
  } else if (event !== "schedule" || !verifiedToday()) {
    for (const mode of MODES) plans[mode].all.push(`${event || "manual"} run`);
  }
} catch (error) {
  console.log(`could not plan: ${error instanceof Error ? error.message : String(error)}`);
  for (const mode of MODES) plans[mode].all.push("the change could not be judged");
}

const plan: { mode: Mode; suites: string }[] = [];
for (const mode of MODES) {
  const { all, loadCheck, suites } = plans[mode];
  const value = plans[mode].value();
  if (value === null) {
    console.log(`${mode}: nothing to run`);
    continue;
  }
  plan.push({ mode, suites: value });
  if (value === "all") {
    console.log(`${mode}: every suite`);
    for (const reason of all) console.log(`  ${reason}`);
    continue;
  }
  console.log(`${mode}: load check${value === "" ? " only" : ` and ${suites.size} suite(s)`}`);
  for (const reason of loadCheck) console.log(`  ${reason}`);
  for (const [name, reasons] of suites) console.log(`  ${name}: ${reasons.join("; ")}`);
}
console.log(`plan=${JSON.stringify(plan)}`);
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `plan=${JSON.stringify(plan)}\n`);
}
