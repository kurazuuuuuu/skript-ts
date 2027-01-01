// Shared fixture for the CLI-entry tests, split by describe (and,
// for the engine-failure cases, by case) into separate files so
// they run in parallel workers instead of one after another in a
// single file. Each file calls setupCliEntryFixture() at its top
// level.
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach } from "vitest";

export const root = join(import.meta.dirname, "..", "..");
export const cliPath = join(root, "src/cli.ts");
export const probeHostPath = join(root, "src/cli/probe-host.ts");
const tsxLoader = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;

export const javaOk = spawnSync("java", ["-version"], { encoding: "utf8" }).status === 0;

export interface CliEntryFixture {
  readonly temp: string;
  newTemp(prefix?: string): string;
  runNode(
    script: string,
    args: string[],
    env: NodeJS.ProcessEnv,
    timeout?: number,
  ): { status: number | null; stdout: string; stderr: string };
  /**
   * Run verify against a server that logs `text` when it reads `command`.
   * `received` is every line the server read, in order.
   */
  verifyEngineFailure(command: string, text: string): VerifyResult;
  /**
   * Run verify in Skript mode, with one script and two drafts that Skript
   * leaves alone, against a server that says it loaded `count`.
   */
  verifySkriptLoad(count: number): VerifyResult;
}

interface VerifyResult {
  status: number | null;
  failed: string[];
  output: string;
  received: string[];
  /** server.properties as the server found it. */
  properties: string;
}

export function setupCliEntryFixture(): CliEntryFixture {
  let temp = "";
  afterEach(() => {
    if (temp !== "") rmSync(temp, { recursive: true, force: true });
    temp = "";
  });

  function newTemp(prefix = "skript-ts-cli-test-"): string {
    temp = mkdtempSync(join(tmpdir(), prefix));
    return temp;
  }

  function runNode(script: string, args: string[], env: NodeJS.ProcessEnv, timeout = 120_000) {
    return spawnSync(process.execPath, ["--import", tsxLoader, script, ...args], {
      cwd: root,
      encoding: "utf8",
      timeout,
      env: { ...process.env, ...env },
    });
  }

  function verify(
    modeArgs: string[],
    env: NodeJS.ProcessEnv,
    drafts: readonly string[] = [],
  ): VerifyResult {
    const dir = newTemp();
    const put = (file: string, content: string): void => {
      mkdirSync(join(dir, file, ".."), { recursive: true });
      writeFileSync(join(dir, file), content);
    };
    put("tsconfig.json", '{ "compilerOptions": { "types": [] }, "files": ["ok.ts"] }');
    put("ok.ts", "export {};");
    const api = JSON.stringify(join(root, "src/index.ts"));
    put("examples/hello.ts", `import { script } from ${api};\nexport const hello = script();`);
    for (const draft of drafts) {
      put(`examples/${draft}`, `import { script } from ${api};\nexport const draft = script();`);
    }
    const suite = (line: string): string =>
      `export default async (t) => { await t.console("${line}"); await t.sleep(500); };`;
    put("examples/behavior/one.behavior.ts", suite("say one"));
    put("examples/behavior/two.behavior.ts", suite("say two"));
    put("server/plugins/none", "");
    put("server/server.properties", "level-seed=1\nspawn-protection=16\nview-distance=4\n");
    put("engine.jar", "");
    put(
      "java",
      `#!/bin/bash
cp server.properties properties-at-start
say() { echo "[12:00:00 INFO]: [skript-ts] $1"; }
if [ -n "$SKRIPT_LOADS" ]; then
  echo "[12:00:00 INFO]: [Skript] All scripts loaded without errors."
  echo "[12:00:00 INFO]: [Skript] Loaded $SKRIPT_LOADS scripts with a total of 1 structures in 0.01 seconds"
fi
echo "[12:00:00 INFO]: Done (1.000s)!"
while read -r line; do
  echo "$line" >> received
  if [ "$line" = "$FAIL_AT" ]; then say "$FAIL_WITH"; fi
  case "$line" in
    "skript reload all") echo "[12:00:00 INFO]: [Skript] Successfully reloaded the config, aliases and all scripts. (1ms)" ;;
    *reload) say "Loaded 1 script(s), 0 top-level structure(s)" ;;
    minecraft:gamerule*) set -- $line; echo "[12:00:00 INFO]: Gamerule $2 is now set to: $3" ;;
    minecraft:difficulty*) echo "[12:00:00 INFO]: The difficulty has been set to Peaceful" ;;
    minecraft:time*) echo "[12:00:00 INFO]: Set the time to 1000" ;;
    minecraft:kill*) echo "[12:00:00 INFO]: No entity was found" ;;
    minecraft:seed) echo "[12:00:00 INFO]: Seed: [1]" ;;
    minecraft:weather*) echo "[12:00:00 INFO]: Set the weather to clear" ;;
    stop) exit 0 ;;
  esac
done
`,
    );
    chmodSync(join(dir, "java"), 0o755);
    const args = [...modeArgs, "--server-dir", "server"];
    const res = spawnSync(
      process.execPath,
      ["--import", tsxLoader, cliPath, "verify", "--no-container", "--json", ...args],
      {
        cwd: dir,
        encoding: "utf8",
        timeout: 120_000,
        env: {
          ...process.env,
          SKRIPT_TS_JAVA: join(dir, "java"),
          ...env,
        },
      },
    );
    const result = JSON.parse(res.stdout) as {
      stages: { name: string; status: string; errors?: string[] }[];
      behavior: { name: string; status: string; error?: string }[];
    };
    const failed = [...result.stages, ...result.behavior].filter((x) => x.status === "failed");
    const received = readFileSync(join(dir, "server", "received"), "utf8")
      .trim()
      .split("\n");
    const properties = readFileSync(join(dir, "server", "properties-at-start"), "utf8");
    return {
      status: res.status,
      failed: failed.map((x) => x.name),
      output: res.stdout,
      received,
      properties,
    };
  }

  // Each stage reads what the engine logged meanwhile (engineFailures).
  const verifyEngineFailure = (command: string, text: string): VerifyResult =>
    verify(["--engine", "--engine-jar", "engine.jar"], { FAIL_AT: command, FAIL_WITH: text });

  const verifySkriptLoad = (count: number): VerifyResult =>
    verify([], { SKRIPT_LOADS: String(count) }, ["-draft.ts", "-old/draft.ts"]);

  return {
    get temp() {
      return temp;
    },
    newTemp,
    runNode,
    verifyEngineFailure,
    verifySkriptLoad,
  };
}
