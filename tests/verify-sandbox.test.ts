// verify-sandbox.sh provisions $SANDBOX_DIR (default server/): every
// file it writes must land there, never at a hard-coded server/ path.
// curl and sha256sum are stubbed so the test needs no network and no
// real jars; the stubs only have to satisfy the script's fetch/verify.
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
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const scriptPath = join(root, ".github/scripts/verify-sandbox.sh");

let temp = "";
afterEach(() => {
  if (temp !== "") rmSync(temp, { recursive: true, force: true });
  temp = "";
});

function stub(name: string, body: string): void {
  const file = join(temp, "bin", name);
  writeFileSync(file, `#!/bin/bash\n${body}\n`);
  chmodSync(file, 0o755);
}

/** Run the script in `work`, for the sandbox in `elsewhere`. */
function provision(env: NodeJS.ProcessEnv = {}) {
  temp = mkdtempSync(join(tmpdir(), "skript-ts-sandbox-"));
  const work = join(temp, "work");
  const sandbox = join(temp, "elsewhere");
  mkdirSync(join(temp, "bin"), { recursive: true });
  mkdirSync(work, { recursive: true });
  stub(
    "curl",
    [
      `printf '%s\\n' "\${!#}" >>"${temp}/urls"`,
      'out=""',
      'prev=""',
      'for a in "$@"; do if [ "$prev" = "-o" ]; then out="$a"; fi; prev="$a"; done',
      "printf 'dummy jar\\n' > \"$out\"",
    ].join("\n"),
  );
  // Consume stdin first: the script pipes the checksum line into
  // `sha256sum -c -` under pipefail, so exiting without reading
  // makes the writer die with SIGPIPE (141) intermittently.
  stub("sha256sum", 'cat >/dev/null\necho "dummy: OK"');

  const result = spawnSync("bash", [scriptPath], {
    cwd: work,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${join(temp, "bin")}:${process.env["PATH"] ?? ""}`,
      SANDBOX_DIR: sandbox,
      SANDBOX_PORT: "29998",
      ...env,
    },
  });
  return { result, work, sandbox };
}

describe("verify-sandbox.sh", () => {
  it("writes every setting into $SANDBOX_DIR and nowhere else", () => {
    const { result, work, sandbox } = provision();
    expect(result.status, result.stderr).toBe(0);

    // Nothing was written relative to the working directory.
    expect(existsSync(join(work, "server"))).toBe(false);

    const properties = readFileSync(join(sandbox, "server.properties"), "utf8");
    expect(properties).toContain("server-port=29998\n");
    expect(properties).toContain("online-mode=false\n");
    expect(properties).toContain("level-type=minecraft\\:flat\n");
    expect(properties).toContain("view-distance=4\n");
    expect(properties).toContain("simulation-distance=3\n");
    expect(readFileSync(join(sandbox, "eula.txt"), "utf8")).toBe("eula=true\n");
    expect(readFileSync(join(sandbox, "bukkit.yml"), "utf8")).toContain("allow-end: false");
    const paperGlobal = readFileSync(join(sandbox, "config/paper-global.yml"), "utf8");
    expect(paperGlobal).toContain("_version: 31");
    expect(paperGlobal).toContain("enable-nether: false");
    expect(paperGlobal).toContain("enabled: false");
    expect(paperGlobal).toContain("worker-threads: 1");
    const spigot = readFileSync(join(sandbox, "spigot.yml"), "utf8");
    expect(spigot).toContain("enable-spam-exclusions: true");
    // Every command, so that no bot is kicked for sending them quickly.
    expect(spigot).toContain("spam-exclusions:\n  - /\n");
    expect(readFileSync(join(sandbox, "plugins/skript-ts/config.json"), "utf8")).toContain(
      "allowPrivateAddresses",
    );
    expect(existsSync(join(sandbox, "paper.jar"))).toBe(true);
    expect(existsSync(join(sandbox, "plugins/Skript.jar"))).toBe(true);
  });

  it("sets up a newer Paper with the plugins that translate for the bots", () => {
    const { result, sandbox } = provision({ SANDBOX_PAPER: "newer" });
    expect(result.status, result.stderr).toBe(0);
    for (const jar of ["paper.jar", "plugins/ViaVersion.jar", "plugins/ViaBackwards.jar"]) {
      expect(existsSync(join(sandbox, jar)), jar).toBe(true);
    }
    expect(existsSync(join(sandbox, "plugins/Skript.jar"))).toBe(false);
    expect(readFileSync(join(sandbox, "server.properties"), "utf8")).toContain(
      "white-list=false\n",
    );
    expect(readFileSync(join(temp, "urls"), "utf8")).toMatch(
      /\/ViaBackwards\/versions\/[\d.]+-SNAPSHOT%2B\d+\/PAPER\/ViaBackwards-[\d.]+-SNAPSHOT\.jar\n/,
    );
  });

  it("refuses a Paper it does not know", () => {
    const { result } = provision({ SANDBOX_PAPER: "26" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('SANDBOX_PAPER is "26"');
  });
});
