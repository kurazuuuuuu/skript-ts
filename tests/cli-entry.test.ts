// The CLI entry point as users run it: `skript-ts tsx src/cli.ts ...`
// spawned as a child process (bin/skript-ts.mjs does the same).
// Covers three failure-output behaviours that unit tests of the
// internals cannot see: top-level --help, the full stage error in
// non-JSON verify output, and the probe host recording an
// unexpected post-boot server exit.
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const cliPath = join(root, "src/cli.ts");
const probeHostPath = join(root, "src/cli/probe-host.ts");
const tsxLoader = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;

const javaOk = spawnSync("java", ["-version"], { encoding: "utf8" }).status === 0;

function runNode(script: string, args: string[], env: NodeJS.ProcessEnv, timeout = 120_000) {
  return spawnSync(process.execPath, ["--import", tsxLoader, script, ...args], {
    cwd: root,
    encoding: "utf8",
    timeout,
    env: { ...process.env, ...env },
  });
}

let temp = "";
afterEach(() => {
  if (temp !== "") rmSync(temp, { recursive: true, force: true });
  temp = "";
});

describe("top-level help", () => {
  it.each(["--help", "-h", "help"])(
    "%s prints usage to stdout and exits 0",
    (flag) => {
      const res = runNode(cliPath, [flag], {});
      expect(res.status, res.stderr).toBe(0);
      expect(res.stdout).toContain("usage:");
      expect(res.stderr).not.toContain("unknown command");
    },
    60_000,
  );
});

describe("verify failure output (non-JSON)", () => {
  it.skipIf(!javaOk)(
    "prints the full stage error, not only its first line",
    () => {
      temp = mkdtempSync(join(tmpdir(), "skript-ts-cli-test-"));
      const serverDir = join(temp, "server");
      // The JVM validates the jar before it validates -Xmx, so a
      // structurally valid (if empty) jar is what lets the heap
      // error surface. Minimal zip with a manifest, base64-encoded.
      mkdirSync(serverDir, { recursive: true });
      writeFileSync(
        join(serverDir, "paper.jar"),
        Buffer.from(
          "UEsDBBQAAAAAAKi7n12yfwLuGQAAABkAAAAUAAAATUVUQS1JTkYvTUFOSUZFU1QuTUZNYW5pZmVzdC1WZXJzaW9uOiAxLjANCg0KUEsBAhQDFAAAAAAAqLufXbJ/Au4ZAAAAGQAAABQAAAAAAAAAAAAAAIABAAAAAE1FVEEtSU5GL01BTklGRVNULk1GUEsFBgAAAAABAAEAQgAAAEsAAAAAAA==",
          "base64",
        ),
      );
      const res = runNode(
        cliPath,
        [
          "verify",
          "--no-behavior",
          "--server-dir",
          serverDir,
          // Keep the transform output out of the repo's build/.
          "--out",
          join(temp, "out"),
        ],
        {
          SKRIPT_TS_SERVER_HEAP: "1GB",
          SKRIPT_TS_JAVA: "java",
        },
        180_000,
      );
      expect(res.status).not.toBe(0);
      expect(res.stdout).toContain("Result: failed");
      expect(res.stdout).toContain("Invalid maximum heap size");
    },
    180_000,
  );
});

describe("probe host (server dies after boot)", () => {
  it("records the unexpected exit in stopped.json and exits nonzero", () => {
    temp = mkdtempSync(join(tmpdir(), "skript-ts-probe-host-"));
    const stateDir = join(temp, "state");
    const serverDir = join(temp, "server");
    mkdirSync(serverDir, { recursive: true });
    const fakeJava = join(temp, "fake-java");
    writeFileSync(
      fakeJava,
      [
        "#!/bin/sh",
        "printf '[12:00:00 INFO]: Done (1.000s)! For help, type \"help\"\\n'",
        "sleep 1",
        "exit 0",
        "",
      ].join("\n"),
    );
    chmodSync(fakeJava, 0o755);
    const res = runNode(
      probeHostPath,
      ["--state-dir", stateDir, "--server-dir", serverDir, "--java", fakeJava],
      {},
      60_000,
    );
    expect(res.status).toBe(1);
    const stoppedPath = join(stateDir, "stopped.json");
    expect(existsSync(stoppedPath)).toBe(true);
    const stopped = JSON.parse(readFileSync(stoppedPath, "utf8")) as { reason?: string };
    expect(stopped.reason).toContain("server exited");
  }, 60_000);
});
