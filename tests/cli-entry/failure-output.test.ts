import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cliPath, javaOk, setupCliEntryFixture } from "./fixture.js";

const fx = setupCliEntryFixture();

describe("verify failure output (non-JSON)", () => {
  it.skipIf(!javaOk)(
    "prints the full stage error, not only its first line",
    () => {
      const temp = fx.newTemp();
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
      const res = fx.runNode(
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
