// How verify.yml divides a long run: verify-split.ts, the times it reads
// (verify-times.sh) and the issue that names the job (verify-report.sh).
// `gh` is a stub.
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { onServers, readTimes, split, type Times } from "../.github/scripts/verify-split.js";

const root = join(import.meta.dirname, "..");

let temp = "";
beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), "skript-ts-split-"));
});
afterEach(() => rmSync(temp, { recursive: true, force: true }));

function write(file: string, text: string): string {
  const path = join(temp, file);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
  return path;
}

/** Run a script with a `gh` that logs its arguments and then does `body`. */
function run(command: string, args: string[], gh: string, env: NodeJS.ProcessEnv = {}) {
  const stub = write("bin/gh", `#!/bin/bash\nprintf '%s\\n' "$*" >>"${temp}/gh.log"\n${gh}\n`);
  chmodSync(stub, 0o755);
  const PATH = `${join(temp, "bin")}:${process.env["PATH"] ?? ""}`;
  return spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, PATH, REPO: "o/r", ...env },
  });
}

const result = (...behavior: [name: string, seconds: number, status?: string][]): string =>
  JSON.stringify({
    stages: [{ name: "Load check", status: "passed" }],
    behavior: behavior.map(([name, seconds, status = "passed"]) => ({
      name,
      status,
      durationMs: seconds * 1000,
    })),
  });

describe("split", () => {
  const suites = Array.from({ length: 79 }, (_, i) => `s${String(i).padStart(2, "0")}`);
  /** From 1 to 65 seconds, the long ones side by side. */
  const measured = new Map(suites.map((name, i) => [name, 1 + (i * i) / 95]));
  const none: Times = { skript: new Map(), engine: new Map() };
  const names = (jobs: { suites: string }[]): string[][] =>
    jobs.map((job) => job.suites.split(","));
  const seconds = (job: string[]): number =>
    job.reduce((total, name) => total + (measured.get(name) ?? 0), 0);

  it("gives every suite of a long run to one of two jobs, which take about as long", () => {
    const jobs = split([{ mode: "engine", suites: "all" }], suites, { ...none, engine: measured });
    expect(jobs.map(({ name, mode }) => [name, mode])).toEqual([
      ["engine-1", "engine"],
      ["engine-2", "engine"],
    ]);
    const [a, b] = names(jobs) as [string[], string[]];
    expect([...a, ...b].sort()).toEqual(suites);
    expect(Math.abs(seconds(a) - seconds(b))).toBeLessThan(10);
  });

  it("divides by number while nothing is measured", () => {
    const jobs = split([{ mode: "skript", suites: "all" }], suites, none);
    expect(names(jobs).map((job) => job.length)).toEqual([40, 39]);
  });

  it("counts a new suite as an average one", () => {
    const jobs = split([{ mode: "engine", suites: "all" }], [...suites, "new"], {
      ...none,
      engine: measured,
    });
    expect(names(jobs).flat().sort()).toEqual(["new", ...suites]);
  });

  it("leaves short runs alone, and a run without suites", () => {
    const plan = [
      { mode: "skript", suites: suites.slice(0, 10).join(",") },
      { mode: "engine", suites: "" },
    ] as const;
    expect(split(plan, suites, none)).toEqual([
      { name: "skript", ...plan[0] },
      { name: "engine", ...plan[1] },
    ]);
    expect(split([], suites, none)).toEqual([]);
  });

  it("divides a long list of names, and only the mode that is long", () => {
    const some = suites.slice(0, 60);
    const plan = [
      { mode: "skript", suites: "s01" },
      { mode: "engine", suites: some.join(",") },
    ] as const;
    const jobs = split(plan, suites, none);
    expect(jobs.map((job) => job.name)).toEqual(["skript", "engine-1", "engine-2"]);
    expect(names(jobs.slice(1)).flat().sort()).toEqual(some);
  });
});

describe("onServers", () => {
  const jobs = split(
    [
      { mode: "skript", suites: "kit" },
      { mode: "engine", suites: "gui" },
    ],
    [],
    { skript: new Map(), engine: new Map() },
  );

  it("runs the engine alone on a newer Paper", () => {
    expect(onServers(jobs, false)).toEqual(jobs.map((job) => ({ ...job, paper: "", java: 21 })));
    expect(onServers(jobs, true)).toEqual([
      { name: "newer-engine", mode: "engine", suites: "gui", paper: "newer", java: 25 },
    ]);
  });
});

describe("verify-split.ts", () => {
  it("reads what passed in the results, and nothing else", () => {
    write("t/verify-results-engine-1/engine-1.json", result(["kit", 3], ["gui", 120, "failed"]));
    write("t/verify-results-engine-2/engine-2.json", result(["text", 30]));
    write("t/verify-results-skript/skript.json", "not JSON");
    write("t/other.json", result(["kit", 99]));
    write("t/verify-results-newer-engine-1/newer-engine-1.json", result(["kit", 99]));
    const times = readTimes(join(temp, "t"));
    expect([...times.engine].sort()).toEqual([
      ["kit", 3],
      ["text", 30],
    ]);
    expect(times.skript.size).toBe(0);
    expect(readTimes(join(temp, "missing")).engine.size).toBe(0);
  });

  it("writes the jobs for the matrix", () => {
    const output = join(temp, "output");
    const done = run("node", [".github/scripts/verify-split.ts", join(temp, "none")], "", {
      PLAN: '[{"mode":"skript","suites":"kit"},{"mode":"engine","suites":"all"}]',
      GITHUB_OUTPUT: output,
    });
    expect(done.status, done.stderr).toBe(0);
    const jobs = JSON.parse(readFileSync(output, "utf8").replace(/^jobs=/, "")) as {
      name: string;
    }[];
    expect(jobs.map((job) => job.name)).toEqual(["skript", "engine-1", "engine-2"]);
  });
});

describe("verify-times.sh", () => {
  const fetchTimes = (gh: string) =>
    run("bash", [".github/scripts/verify-times.sh", join(temp, "times")], gh);
  /** `gh api` with the real jq, as gh has it built in. */
  const api = (file: string): string => `jq -r "\${!#}" "${temp}/${file}"`;
  const artifact = (id: number, more: object = {}, run: object = {}) => ({
    expired: false,
    ...more,
    workflow_run: { id, head_branch: "main", repository_id: 7, head_repository_id: 7, ...run },
  });

  it("takes the newest run on main that left results", () => {
    const artifacts = [
      artifact(9, {}, { head_branch: "topic" }),
      artifact(8, {}, { head_repository_id: 66 }),
      artifact(7, { expired: true }),
      artifact(3),
      artifact(2),
      artifact(1),
    ];
    write("artifacts.json", JSON.stringify({ artifacts }));
    const done = fetchTimes(
      `case "$*" in *name=verify-results-engine-1*) ${api("artifacts.json")} ;; api*) ;; *" 3 "*) exit 1 ;; esac`,
    );
    expect(done.status, done.stderr).toBe(0);
    expect(done.stdout).toContain("times: run 2");
    const log = readFileSync(join(temp, "gh.log"), "utf8");
    expect(log.match(/run download \d+/g)).toEqual(["run download 3", "run download 2"]);
  });

  it("does without when GitHub does not answer", () => {
    const done = fetchTimes("exit 1");
    expect(done.status).toBe(0);
    expect(done.stdout).toContain("none measured yet");
  });
});

describe("verify-plan.ts on a daily run", () => {
  const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" });
  /** The plan, when this commit passed the daily runs of one workflow alone. */
  const planned = (paper: string, passed: string): string | undefined => {
    const gh = `case "$*" in *"--workflow ${passed} "*) echo ${head.stdout.trim()} ;; esac`;
    const env = { GITHUB_EVENT_NAME: "schedule", PAPER: paper, GITHUB_OUTPUT: "" };
    const done = run("node", [".github/scripts/verify-plan.ts"], gh, env);
    expect(done.status, done.stderr).toBe(0);
    return /^plan=(.*)$/m.exec(done.stdout)?.[1];
  };

  it("skips a commit only when it passed on the same Paper", () => {
    expect(planned("", "verify.yml")).toBe("[]");
    expect(planned("newer", "verify-newer.yml")).toBe("[]");
    expect(planned("", "verify-newer.yml")).toContain("all");
    expect(planned("newer", "verify.yml")).toContain("all");
  });
});

describe("verify-report.sh", () => {
  const report = (jobs: [name: string, conclusion: string, started: string][], paper = "") => {
    const at = (time: string): string => `2027-01-01T${time}:00Z`;
    write(
      "jobs.json",
      JSON.stringify({
        jobs: jobs.map(([name, conclusion, started]) => ({
          name,
          conclusion,
          started_at: at(started),
        })),
      }),
    );
    const left = {
      "engine-2": "01:20",
      "newer-engine-1": "01:20",
      "skript-1": "01:20",
      "skript-2": "01:20",
    };
    write(
      "artifacts.json",
      JSON.stringify({
        artifacts: Object.entries(left).map(([job, time]) => ({
          name: `verify-logs-${job}`,
          created_at: at(time),
        })),
      }),
    );
    write("a/verify-logs-engine-2/verify-results/engine-2.json", result(["gui", 9, "failed"]));
    write(
      "a/verify-logs-newer-engine-1/verify-results/newer-engine-1.json",
      result(["paint", 9, "failed"]),
    );
    write("a/verify-logs-skript-1/verify-results/skript-1.json", "");
    write("a/verify-logs-skript-2/server/logs/latest.log", "");
    const gh = `case "$*" in
      *runs/1/jobs*) jq -r "\${!#}" "${temp}/jobs.json" ;;
      *runs/1/artifacts*) jq -r "\${!#}" "${temp}/artifacts.json" ;;
      "run download"*) mkdir -p "\${!#}" && cp -R "${temp}/a/$7/" "\${!#}" ;;
    esac`;
    const done = run("bash", [".github/scripts/verify-report.sh"], gh, {
      RESULT: "failure",
      PAPER: paper,
      SHA: "abc",
      RUN_ID: "1",
      RUN_URL: "https://example.invalid/1",
    });
    expect(done.status, done.stderr).toBe(0);
    const log = readFileSync(join(temp, "gh.log"), "utf8");
    expect(log).toContain("issue create");
    return log.slice(log.indexOf("issue create"));
  };

  it("names the job of each failed suite, and a job without a result", () => {
    const issue = report([
      ["Plan verification", "success", "01:00"],
      ["Verify engine-1", "success", "01:01"],
      ["Verify engine-2", "failure", "01:01"],
      ["Verify skript-1", "failure", "01:01"],
      ["Verify skript-2", "timed_out", "01:01"],
      ["Verify (Skript + engine)", "failure", "01:30"],
    ]);
    expect(issue.match(/^- .*$/gm)).toEqual([
      "- engine-2: スイート `gui`",
      "- skript-1: 結果を読み取れませんでした（failure）",
      "- skript-2: 結果を読み取れませんでした（timed_out）",
    ]);
  });

  it("keeps an issue of its own for the newer Paper, and says which one it is", () => {
    const issue = report(
      [
        ["Newer Paper / Plan verification", "success", "01:00"],
        ["Newer Paper / Verify newer-engine-1", "failure", "01:01"],
        ["Newer Paper / Verify newer-engine-2", "cancelled", "01:01"],
        ["Newer Paper / Verify (Skript + engine)", "failure", "01:30"],
      ],
      "newer",
    );
    expect(issue).toContain("--title 新しい Paper での日次の検証が失敗している");
    expect(issue).toMatch(/（Paper (?!1\.21\.11)[\d.]+、コミット abc）/);
    expect(issue.match(/^- .*$/gm)).toEqual([
      "- newer-engine-1: スイート `paint`",
      "- newer-engine-2: 結果を読み取れませんでした（cancelled）",
    ]);
    const supported = report([["Verify engine-2", "failure", "01:01"]]);
    expect(supported).toContain("--title 日次の全スイート検証が失敗している");
    expect(supported).toContain("（Paper 1.21.11、コミット abc）");
  });

  it("names a job that left nothing behind", () => {
    const issue = report([
      ["Plan verification", "success", "01:00"],
      ["Verify engine-1", "cancelled", "01:01"],
    ]);
    expect(issue.match(/^- .*$/gm)).toEqual([
      "- engine-1: 結果を読み取れませんでした（cancelled）",
    ]);
    expect(report([["Plan verification", "failure", "01:00"]])).toContain("- Plan verification: ");
  });

  it("does not take the results of an earlier attempt for those of the last", () => {
    const issue = report([
      ["Verify engine-2", "success", "02:00"], // passed when it ran again
      ["Verify skript-1", "failure", "02:00"], // failed again, without results
    ]);
    expect(issue).not.toContain("gui");
    expect(issue.match(/^- .*$/gm)).toEqual(["- skript-1: 結果を読み取れませんでした（failure）"]);
  });

  it("still opens an issue when the jobs cannot be read", () => {
    expect(report([])).toContain("失敗したスイートは結果から読み取れませんでした");
  });
});
