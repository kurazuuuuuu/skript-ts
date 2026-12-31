// `verify --container`: what goes into the container and what does not.
// How it is started, stopped and cleaned up is in container-run.test.ts.
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindMount,
  containerArgs,
  containerByDefault,
  forwardedVariables,
  resolveImage,
} from "../src/cli/container.js";
import { handOverReports, wanted } from "../src/cli/container-entry.js";
import { verifyImageTag } from "../src/cli/container-image.js";
import { packageRootDir } from "../src/cli/toolchain.js";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "skript-ts-container-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("wanted", () => {
  const copied = (path: string): boolean => wanted(join("/host/project", path));

  it("keeps secrets and what belongs to the host out of the copy", () => {
    for (const path of [
      ".env",
      ".env.local",
      "examples/.env",
      ".git",
      "node_modules",
      "tools/ai-review/node_modules",
      "server",
      "build",
      ".verify-container",
      "engine/build/classes",
    ]) {
      expect(copied(path), path).toBe(false);
    }
  });

  it("copies the sources and the engine jar", () => {
    for (const path of [
      "",
      "src/cli.ts",
      "examples/behavior",
      ".github/scripts/verify-sandbox.sh",
      "engine/build/libs/engine.jar",
      "src/server/index.ts",
    ]) {
      expect(copied(path), path).toBe(true);
    }
  });
});

describe("handOverReports", () => {
  it("does not fail when the logs were deleted during the run", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => handOverReports(join(dir, "gone"))).not.toThrow();
    expect(error).toHaveBeenCalledWith(expect.stringContaining("Could not hand over"));
    error.mockRestore();
  });
});

describe("containerByDefault", () => {
  const here = { rootDir: packageRootDir(), srcDir: join(packageRootDir(), "examples") };

  it("is off unless SKRIPT_TS_CONTAINER is 1", () => {
    expect(containerByDefault({}, ["--json"], here)).toBe(false);
    expect(containerByDefault({ SKRIPT_TS_CONTAINER: "" }, ["--json"], here)).toBe(false);
    expect(containerByDefault({ SKRIPT_TS_CONTAINER: "0" }, ["--json"], here)).toBe(false);
    expect(containerByDefault({ SKRIPT_TS_CONTAINER: "1" }, ["--json"], here)).toBe(true);
    expect(() => containerByDefault({ SKRIPT_TS_CONTAINER: "yes" }, ["--json"], here)).toThrow(
      /use 1 or 0/,
    );
  });

  it("leaves a project that only uses skript-ts alone", () => {
    expect(
      containerByDefault({ SKRIPT_TS_CONTAINER: "1" }, [], { rootDir: dir, srcDir: dir }),
    ).toBe(false);
  });

  it("leaves sources outside the checkout alone", () => {
    expect(containerByDefault({ SKRIPT_TS_CONTAINER: "1" }, [], { ...here, srcDir: dir })).toBe(
      false,
    );
  });

  // .githooks/gate.sh prepares a server and passes these.
  it("gives way to options that name things on this machine", () => {
    for (const option of ["--server-dir", "--java", "--out", "--no-fresh"]) {
      expect(containerByDefault({ SKRIPT_TS_CONTAINER: "1" }, [option, "x"], here)).toBe(false);
    }
  });
});

describe("containerArgs", () => {
  it("passes the options of verify on, without --container", () => {
    expect(
      containerArgs(
        ["--container", "--engine", "--src", "examples", "--suites", "", "--json"],
        "/jar",
      ),
    ).toEqual(["--engine", "--src", "examples", "--suites", "", "--json"]);
  });

  it("replaces the engine jar by its place in the container", () => {
    expect(containerArgs(["--engine-jar", "out/a.jar", "--engine"], "/jar")).toEqual([
      "--engine-jar",
      "/jar",
      "--engine",
    ]);
  });

  it("refuses options that name things on this machine", () => {
    for (const option of ["--server-dir", "--java", "--out", "--no-fresh"]) {
      expect(() => containerArgs(["--container", option, "x"], "/jar")).toThrow(
        `${option} has no effect in a container`,
      );
    }
  });
});

describe("forwardedVariables", () => {
  it("names only the variables the engine, the suites and the server read", () => {
    const env = {
      PATH: "/bin",
      GITHUB_TOKEN: "secret",
      SKRIPT_TS_CONTAINER: "1",
      SKRIPT_TS_SERVER_HEAP: "1G",
      SKRIPTTS_CF_TOKEN: "test-token",
      SKRIPTTS_CF_API_BASE_URL: "http://127.0.0.1:8794",
    };
    expect(forwardedVariables(env)).toEqual([
      "SKRIPTTS_CF_API_BASE_URL",
      "SKRIPTTS_CF_TOKEN",
      "SKRIPT_TS_SERVER_HEAP",
    ]);
  });
});

describe("resolveImage", () => {
  it("adds the content hash to a name without a tag", () => {
    expect(resolveImage("ghcr.io/a/b", "abc")).toEqual({ ref: "ghcr.io/a/b:abc", buildable: true });
    expect(resolveImage("localhost:5000/b", "abc")).toEqual({
      ref: "localhost:5000/b:abc",
      buildable: true,
    });
  });

  it("takes a name with a tag or digest as it is", () => {
    for (const ref of ["mine:latest", "localhost:5000/b:1", "a/b@sha256:0123"]) {
      expect(resolveImage(ref, "abc")).toEqual({ ref, buildable: false });
    }
  });
});

describe("bindMount", () => {
  it("quotes the path, which may contain the separator", () => {
    expect(bindMount('/a,b/"c"', "/in", true)).toBe(
      'type=bind,"source=/a,b/""c""",target=/in,readonly',
    );
  });
});

describe("verifyImageTag", () => {
  const copy = (): string => {
    const root = packageRootDir();
    for (const file of ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "docker"]) {
      cpSync(join(root, file), join(dir, file), { recursive: true });
    }
    return dir;
  };
  const change = (file: string, text: string): string => {
    writeFileSync(join(dir, file), text);
    return verifyImageTag(dir);
  };

  it("changes with what gets installed, not with the version", () => {
    const tag = verifyImageTag(copy());
    expect(tag).toMatch(/^[0-9a-f]{16}$/);
    const manifest = JSON.stringify({ packageManager: "pnpm@1.0.0", dependencies: { a: "1" } });
    const other = change("package.json", manifest);
    expect(other).not.toBe(tag);
    expect(
      change("package.json", JSON.stringify({ ...JSON.parse(manifest), version: "2", bin: {} })),
    ).toBe(other);
    expect(change("pnpm-lock.yaml", "lockfileVersion: 0")).not.toBe(other);
  });
});

describe("verify --container without a usable Docker", () => {
  // `docker` is whatever this directory holds, or nothing.
  const verify = (): { status: number | null; stdout: string; stderr: string } => {
    const root = packageRootDir();
    return spawnSync(
      process.execPath,
      [join(root, "bin", "skript-ts.mjs"), "verify", "--container", "--json"],
      { cwd: root, env: { PATH: join(dir, "bin") }, encoding: "utf8" },
    );
  };

  it("says so when it is not installed", () => {
    const res = verify();
    expect(res.stderr).toContain("there is no `docker` command");
    expect(JSON.parse(res.stdout)).toMatchObject({
      ok: false,
      stages: [{ name: "Container", status: "failed" }],
    });
    expect(res.status).toBe(2);
  });

  it("says so when it is not running", () => {
    mkdirSync(join(dir, "bin"));
    const fake = join(dir, "bin", "docker");
    writeFileSync(fake, '#!/bin/sh\necho "Cannot connect to the Docker daemon" >&2\nexit 1\n');
    chmodSync(fake, 0o755);
    const res = verify();
    expect(res.stderr).toContain("Docker is not running");
    expect(res.stderr).toContain("Cannot connect to the Docker daemon");
    expect(res.status).toBe(2);
  });
});
