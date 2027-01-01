// Divide what verify-plan.ts chose among the jobs of verify.yml, so that
// a long run takes half as long. The hook does not: it runs a plan on
// one machine, and only short ones.
//
//   PLAN='[{"mode", "suites"}, ...]' verify-split.ts TIMES_DIR
//
// TIMES_DIR has the `verify --json` results of an earlier run on main
// (verify-times.sh). Nothing here lists suites by hand: a new one counts
// as an average suite until a run on main has measured it.
//
// Writes `jobs` to $GITHUB_OUTPUT: a JSON array of {"name", "mode",
// "suites", "paper", "java"}. The name is the mode, or "engine-1",
// "engine-2". With NEWER_PAPER=true the jobs in engine mode are there a
// second time, as "newer-engine-1", on a newer Paper
// (verify-sandbox.sh).
import { appendFileSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

const JOBS = 2;
/** Shorter runs stay whole: every job needs more than a minute to set up. */
const LONG_SECONDS = 600;
/** When nothing has been measured. */
const USUAL_SECONDS = 12;

type Mode = "skript" | "engine";
export interface Planned {
  mode: Mode;
  /** The argument of `verify --suites`: "all", or names, or "". */
  suites: string;
}
export interface Job extends Planned {
  name: string;
}
/** The server of a job: $SANDBOX_PAPER, and the Java it needs. */
const SUPPORTED = { paper: "", java: 21 };
const NEWER = { paper: "newer", java: 25 };
export type ServerJob = Job & { paper: string; java: number };

/** Seconds by suite, for each mode. */
export type Times = Readonly<Record<Mode, ReadonlyMap<string, number>>>;

const sum = (values: Iterable<number>): number => [...values].reduce((a, b) => a + b, 0);

/** What a suite is expected to take, with the pause of a second after it. */
function estimator(times: ReadonlyMap<string, number>): (suite: string) => number {
  const average = times.size === 0 ? USUAL_SECONDS : sum(times.values()) / times.size;
  return (suite) => (times.get(suite) ?? average) + 1;
}

/** `all` are the names of every suite there is. */
export function split(plan: readonly Planned[], all: readonly string[], times: Times): Job[] {
  return plan.flatMap(({ mode, suites }) => {
    const names = suites === "all" ? [...all] : suites.split(",").filter((name) => name !== "");
    const seconds = estimator(times[mode]);
    if (names.length < JOBS || sum(names.map(seconds)) < LONG_SECONDS) {
      return [{ name: mode, mode, suites }];
    }
    // The longest first, each to the job that has the least so far.
    const jobs = Array.from({ length: JOBS }, () => ({ names: [] as string[], seconds: 0 }));
    for (const name of names.sort((a, b) => seconds(b) - seconds(a) || (a < b ? -1 : 1))) {
      const least = jobs.reduce((a, b) => (b.seconds < a.seconds ? b : a));
      least.names.push(name);
      least.seconds += seconds(name);
    }
    return jobs.map((job, i) => ({
      name: `${mode}-${i + 1}`,
      mode,
      suites: job.names.sort().join(","),
    }));
  });
}

/** Give every job its server, and repeat the engine on a newer Paper. */
export function onServers(jobs: readonly Job[], newerPaper: boolean): ServerJob[] {
  const engine = newerPaper ? jobs.filter((job) => job.mode === "engine") : [];
  return [
    ...jobs.map((job) => ({ ...job, ...SUPPORTED })),
    ...engine.map((job) => ({ ...job, ...NEWER, name: `newer-${job.name}` })),
  ];
}

/** Read the result files below a directory: "engine.json", "engine-1.json", ... */
export function readTimes(dir: string): Times {
  const times = { skript: new Map<string, number>(), engine: new Map<string, number>() };
  let files: string[] = [];
  try {
    files = readdirSync(dir, { recursive: true, encoding: "utf8" });
  } catch {
    // Nothing was fetched.
  }
  for (const file of files) {
    const mode = /^(skript|engine)(-\d+)?\.json$/.exec(basename(file))?.[1] as Mode | undefined;
    if (mode === undefined) continue;
    try {
      const { behavior } = JSON.parse(readFileSync(join(dir, file), "utf8")) as {
        behavior: { name: string; status: string; durationMs: number }[];
      };
      for (const { name, status, durationMs } of behavior) {
        // One that failed may have stopped early, or waited in vain.
        if (status === "passed" && durationMs >= 0) times[mode].set(name, durationMs / 1000);
      }
    } catch (error) {
      console.log(`ignored ${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return times;
}

if (import.meta.main) {
  const all = readdirSync("examples/behavior")
    .filter((name) => name.endsWith(".behavior.ts"))
    .map((name) => name.slice(0, -".behavior.ts".length))
    .sort();
  const times = readTimes(process.argv[2] ?? "");
  console.log(`measured: ${times.skript.size} in Skript mode, ${times.engine.size} in engine mode`);
  const jobs = split(JSON.parse(process.env.PLAN ?? "") as Planned[], all, times);
  for (const { name, mode, suites } of jobs) {
    if (suites === "all" || name === mode) {
      console.log(`${name}: in one job`);
      continue;
    }
    const names = suites.split(",");
    const seconds = Math.round(sum(names.map(estimator(times[mode]))));
    console.log(`${name}: ${names.length} suites, about ${seconds} s: ${names.join(" ")}`);
  }
  const onPaper = onServers(jobs, process.env.NEWER_PAPER === "true");
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `jobs=${JSON.stringify(onPaper)}\n`);
  }
}
