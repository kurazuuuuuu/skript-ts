// `verify --container` as a process, in a copy of the checkout and with a
// `docker` that only writes down what it is asked to do. It shows what
// the CLI starts, stops and deletes; that this suits the real Docker is
// for a real run to show.
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { setupContainerRunFixture } from "./fixture.js";

const fx = setupContainerRunFixture();

describe("the container", () => {
  it("gets the project read-only, the limits, and only the variables it may see", async () => {
    // Names in --suites are checked before anything starts.
    mkdirSync(join(fx.root, "examples", "behavior"), { recursive: true });
    writeFileSync(join(fx.root, "examples", "behavior", "kit.behavior.ts"), "");
    const { result } = fx.start({}, ["--engine", "--suites", "kit"], {
      SKRIPTTS_CF_TOKEN: "value-of-the-token",
      GITHUB_TOKEN: "other-secret",
      SKRIPT_TS_CONTAINER_MEMORY: "2g",
    });
    expect((await result).code).toBe(0);

    const args = fx.runArgs();
    expect(args).toEqual(
      expect.arrayContaining([
        "--rm",
        "--init",
        "--interactive",
        "--pull=never",
        "--memory=2g",
        "--memory-swap=2g",
        "--label=dev.skript-ts.verify=run",
        `--label=dev.skript-ts.verify.host=${hostname()}`,
        `--mount=type=bind,"source=${fx.root}",target=/host/project,readonly`,
      ]),
    );
    const [report] = readdirSync(fx.reportsDir());
    expect(report).toMatch(/^\d{14}-engine-\d+$/);
    expect(args.filter((arg) => arg.startsWith("--mount=")).slice(1)).toEqual([
      `--mount=type=bind,"source=${join(fx.reportsDir(), report as string)}",target=/host/reports`,
      expect.stringMatching(
        /^--mount=type=volume,source=skript-ts-verify-server-[0-9a-f]{16},target=\/host\/server-files$/,
      ),
    ]);
    // Nothing published, and no value on a command line.
    expect(args.filter((arg) => /^(-p|--publish|--network|--privileged)/.test(arg))).toEqual([]);
    expect(args.filter((arg) => arg.startsWith("--env"))).toEqual(["--env=SKRIPTTS_CF_TOKEN"]);
    expect(JSON.stringify(fx.calls())).not.toMatch(/value-of-the-token|other-secret/);

    const image = args.findIndex((arg) => /^ghcr\.io\/.*:[0-9a-f]{16}$/.test(arg));
    expect(args.slice(image + 1)).toEqual([
      "node",
      "/host/project/src/cli/container-entry.ts",
      fx.root,
      "--engine",
      "--suites",
      "kit",
    ]);
  });

  it.each([
    [0, 0],
    [1, 1],
    [2, 2],
    // Docker's own: could not run it, command not found, killed.
    [125, 2],
    [127, 2],
    [137, 2],
  ])("ending with %i makes the CLI end with %i", async (code, expected) => {
    const res = await fx.start({ run: { code } }).result;
    expect(res.code).toBe(expected);
    expect(res.stderr.includes("Server logs of this run: .verify-container/")).toBe(code !== 0);
  });
});
