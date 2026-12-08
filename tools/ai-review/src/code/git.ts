import { spawn } from "node:child_process";

const DIFF_OPTIONS = [
  "--text",
  "--no-color",
  "--no-ext-diff",
  "--no-textconv",
  "--src-prefix=a/",
  "--dst-prefix=b/",
  "--diff-algorithm=myers",
  "-M",
];

export function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "git",
      [
        "-c",
        "core.quotePath=false",
        "-c",
        "core.attributesFile=/dev/null",
        "--literal-pathspecs",
        ...args,
      ],
      { cwd },
    );
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on("data", (d: Buffer) => stdout.push(d));
    child.stderr.on("data", (d: Buffer) => stderr.push(d));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(Buffer.concat(stdout).toString("utf8"));
      else
        reject(
          new Error(
            `git ${args.join(" ")} exited ${code}: ${Buffer.concat(stderr).toString("utf8").trim()}`,
          ),
        );
    });
  });
}

export function gitDiff(
  cwd: string,
  base: string,
  head: string,
  extra: string[],
  paths?: string[],
): Promise<string> {
  const args = ["diff", ...DIFF_OPTIONS, ...extra, base, head];
  if (paths) args.push("--", ...paths);
  return git(cwd, args);
}

export function gitPatch(
  cwd: string,
  base: string,
  head: string,
  paths: string[],
): Promise<string> {
  return gitDiff(cwd, base, head, ["--patch", "-U3"], paths);
}
