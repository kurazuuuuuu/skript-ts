import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEAD_PID, setupContainerRunFixture } from "./fixture.js";

const fx = setupContainerRunFixture();

describe("cleaning up", () => {
  it("removes only containers of this tool and machine whose CLI is gone", async () => {
    const { result } = fx.start({
      ps: [`dead ${DEAD_PID}`, `alive ${process.pid}`, "unlabelled ", "odd pid"],
    });
    expect((await result).code).toBe(0);
    expect(fx.callsOf("ps")).toEqual([
      [
        "ps",
        "--all",
        "--filter=label=dev.skript-ts.verify=run",
        `--filter=label=dev.skript-ts.verify.host=${hostname()}`,
        '--format={{.ID}} {{.Label "dev.skript-ts.verify.pid"}}',
      ],
    ]);
    expect(fx.callsOf("rm")).toEqual([["rm", "--force", "dead"]]);
    // The complete list: no prune, no other removal.
    expect(fx.calls().map((args) => args.slice(0, args[0] === "run" ? 1 : 2))).toEqual([
      ["version", "--format"],
      ["ps", "--all"],
      ["rm", "--force"],
      ["image", "inspect"],
      ["volume", "create"],
      ["run"],
    ]);
  });

  it("drops the oldest logs of ended runs and nothing else", async () => {
    const ended = Array.from(
      { length: 12 },
      (_, i) => `202601010000${String(i).padStart(2, "0")}-skript-${DEAD_PID}`,
    );
    const others = [
      `20250101000000-engine-${process.pid}`, // still running
      `20250101000000-notes-${DEAD_PID}`,
      `mine-${DEAD_PID}`,
      "notes",
    ];
    for (const name of [...ended, ...others]) {
      mkdirSync(join(fx.reportsDir(), name), { recursive: true });
    }
    expect((await fx.start({}).result).code).toBe(0);
    const left = readdirSync(fx.reportsDir()).filter((name) => !fx.hasLog(name));
    // Nine, and the new one makes ten.
    expect(left.sort()).toEqual([...ended.slice(3), ...others].sort());
  });

  it("keeps the logs of a run when build/ is deleted meanwhile", async () => {
    mkdirSync(join(fx.root, "build"));
    const { result } = fx.start({ run: { until: "stdin closes" } });
    await fx.running();
    rmSync(join(fx.root, "build"), { recursive: true });
    process.kill(fx.cliPid(), "SIGINT");
    expect((await result).code).toBe(130);
    expect(readdirSync(fx.reportsDir()).filter((name) => fx.hasLog(name))).toHaveLength(1);
  });
});
