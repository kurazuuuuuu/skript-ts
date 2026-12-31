import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { probeHostPath, setupCliEntryFixture } from "./fixture.js";

const fx = setupCliEntryFixture();

describe("probe host (server dies after boot)", () => {
  it("records the unexpected exit in stopped.json and exits nonzero", () => {
    const temp = fx.newTemp("skript-ts-probe-host-");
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
    const res = fx.runNode(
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
