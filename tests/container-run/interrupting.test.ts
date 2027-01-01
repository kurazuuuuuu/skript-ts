import { describe, expect, it } from "vitest";
import { setupContainerRunFixture } from "./fixture.js";

const fx = setupContainerRunFixture();

describe("interrupting", () => {
  it.each([
    ["SIGINT", 130],
    ["SIGTERM", 143],
    ["SIGHUP", 129],
  ] as const)("%s closes the container's stdin and exits with %i", async (signal, code) => {
    const { result } = fx.start({ run: { until: "stdin closes" } });
    await fx.running();
    process.kill(fx.cliPid(), signal);
    const res = await result;
    expect(res.code).toBe(code);
    expect(res.stderr).toContain("Interrupted");
    expect(fx.callsOf("stdin closed")).toHaveLength(1);
    expect(fx.callsOf("rm")).toEqual([]);
  });

  it.each(["CLI", "launcher"])("a killed %s closes the container's stdin, too", async (which) => {
    const { launcher } = fx.start({ run: { until: "stdin closes" } });
    await fx.running();
    process.kill(which === "CLI" ? fx.cliPid() : (launcher.pid as number), "SIGKILL");
    await fx.until(() => fx.callsOf("stdin closed").length === 1);
  });
});
