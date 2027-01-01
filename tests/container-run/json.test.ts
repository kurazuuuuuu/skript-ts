import { describe, expect, it } from "vitest";
import { setupContainerRunFixture } from "./fixture.js";

const fx = setupContainerRunFixture();

describe("--json", () => {
  const failure = (stdout: string): unknown =>
    (JSON.parse(stdout) as { stages: { errors: string[] }[] }).stages[0]?.errors[0];

  it("passes the result of the container on as it is", async () => {
    const stdout = '{"ok": false}\n';
    expect(await fx.start({ run: { code: 1, stdout } }, ["--json"]).result).toMatchObject({
      code: 1,
      stdout,
    });
  });

  it("reports a container that ended without a result", async () => {
    const res = await fx.start({ run: { code: 125 } }, ["--json"]).result;
    expect(res.code).toBe(2);
    expect(JSON.parse(res.stdout)).toMatchObject({
      command: "verify",
      mode: "skript",
      ok: false,
      stages: [{ name: "Container", status: "failed" }],
    });
    expect(failure(res.stdout)).toContain("ended without a result (exit code 125");
  });

  it("reports an image that cannot be built", async () => {
    const res = await fx.start({ build: 1 }, ["--json"]).result;
    expect(res.code).toBe(2);
    expect(failure(res.stdout)).toContain("no space left on device");
    expect(fx.callsOf("run")).toEqual([]);
  });
});
