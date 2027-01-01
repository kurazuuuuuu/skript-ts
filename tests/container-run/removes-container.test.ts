import { describe, expect, it } from "vitest";
import { setupContainerRunFixture } from "./fixture.js";

const fx = setupContainerRunFixture();

describe("interrupting", () => {
  it("removes a container that stays, and says so when that fails", async () => {
    const { result } = fx.start({
      run: { until: "killed" },
      rm: { code: 1, stderr: "permission denied" },
    });
    await fx.running();
    process.kill(fx.cliPid(), "SIGINT");
    const res = await result;
    expect(res.code).toBe(130);
    const name = fx.runOption("--name=") as string;
    expect(name).toMatch(new RegExp(`^skript-ts-verify-${fx.cliPid()}-[0-9a-f]{6}$`));
    expect(fx.callsOf("rm")).toEqual([["rm", "--force", name]]);
    expect(res.stderr).toContain("Could not remove the container (permission denied)");
    expect(res.stderr).toContain(`docker rm --force ${name}`);
  }, 15_000);
});
