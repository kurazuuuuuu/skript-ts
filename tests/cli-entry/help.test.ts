// The CLI entry point as users run it: `skript-ts tsx src/cli.ts ...`
// spawned as a child process (bin/skript-ts.mjs does the same).
import { describe, expect, it } from "vitest";
import { cliPath, setupCliEntryFixture } from "./fixture.js";

const fx = setupCliEntryFixture();

describe("top-level help", () => {
  it.each(["--help", "-h", "help"])(
    "%s prints usage to stdout and exits 0",
    (flag) => {
      const res = fx.runNode(cliPath, [flag], {});
      expect(res.status, res.stderr).toBe(0);
      expect(res.stdout).toContain("usage:");
      expect(res.stderr).not.toContain("unknown command");
    },
    60_000,
  );
});
