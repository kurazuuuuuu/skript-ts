// Engine plugin-set coverage: the PlaceholderAPI jar deployed in
// engine mode is checksum-pinned (engine/libs/<jar>.sha512, written
// by engine/fetch-libs.sh), and installEngine must re-verify that
// pin at deploy time — a jar whose bits changed after fetching, or
// whose pin went missing, must never reach the sandbox.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  engineFailures,
  engineJarPath,
  installEngine,
  PAPI_LIBS_JAR,
  PAPI_SANDBOX_JAR,
  resolveEngineJar,
  TEST_PLUGIN_JAR,
  uninstallEngine,
  VAULT_LIBS_JAR,
  VAULT_SANDBOX_JAR,
  verifyPinnedJar,
} from "../src/cli/engine.js";
import { packageRootDir } from "../src/cli/toolchain.js";

const ENGINE_JAR_BYTES = Buffer.from("fake engine jar\n");
const PAPI_JAR_BYTES = Buffer.from("fake placeholderapi jar\n");

function sha512(bytes: Buffer): string {
  return createHash("sha512").update(bytes).digest("hex");
}

interface Layout {
  rootDir: string;
  serverDir: string;
  pluginsDir: string;
  papiLib: string;
  papiPin: string;
}

/** Root with a built engine jar and a server with an empty plugins dir. */
function makeLayout(tempDir: string): Layout {
  const rootDir = join(tempDir, "root");
  const serverDir = join(tempDir, "server");
  const pluginsDir = join(serverDir, "plugins");
  mkdirSync(join(rootDir, "engine", "build"), { recursive: true });
  mkdirSync(join(rootDir, "engine", "libs"), { recursive: true });
  mkdirSync(pluginsDir, { recursive: true });
  writeFileSync(join(rootDir, "engine", "build", "skript-ts.jar"), ENGINE_JAR_BYTES);
  return {
    rootDir,
    serverDir,
    pluginsDir,
    papiLib: join(rootDir, "engine", "libs", PAPI_LIBS_JAR),
    papiPin: join(rootDir, "engine", "libs", `${PAPI_LIBS_JAR}.sha512`),
  };
}

describe("the plugins of this repository's own samples", () => {
  let tempDir = "";

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "skript-ts-engine-"));
  });

  afterEach(() => rmSync(tempDir, { recursive: true, force: true }));

  function layoutWithVault(pinned: Buffer): Layout {
    const layout = makeLayout(tempDir);
    const vault = Buffer.from("fake vault jar\n");
    writeFileSync(join(layout.rootDir, "engine", "build", TEST_PLUGIN_JAR), "fake test plugin\n");
    writeFileSync(join(layout.rootDir, "engine", "libs", VAULT_LIBS_JAR), vault);
    writeFileSync(
      join(layout.rootDir, "engine", "libs", `${VAULT_LIBS_JAR}.sha512`),
      sha512(Buffer.concat([vault, pinned])),
    );
    return layout;
  }
  const deployed = (layout: Layout): string[] =>
    [TEST_PLUGIN_JAR, VAULT_SANDBOX_JAR].filter((jar) => existsSync(join(layout.pluginsDir, jar)));

  it("are deployed only when asked for, and removed again", () => {
    const layout = layoutWithVault(Buffer.alloc(0));
    installEngine(layout.rootDir, layout.serverDir);
    expect(deployed(layout)).toEqual([]);
    installEngine(layout.rootDir, layout.serverDir, { testPlugins: true });
    expect(deployed(layout)).toEqual([TEST_PLUGIN_JAR, VAULT_SANDBOX_JAR]);
    uninstallEngine(layout.rootDir, layout.serverDir);
    expect(deployed(layout)).toEqual([]);
  });

  it("leaves a Vault.jar the user placed there", () => {
    const layout = layoutWithVault(Buffer.alloc(0));
    const mine = Buffer.from("the user's own vault jar\n");
    writeFileSync(join(layout.pluginsDir, VAULT_SANDBOX_JAR), mine);

    const result = uninstallEngine(layout.rootDir, layout.serverDir);

    expect(readFileSync(join(layout.pluginsDir, VAULT_SANDBOX_JAR)).equals(mine)).toBe(true);
    expect(result.note).toContain(`${VAULT_SANDBOX_JAR} kept`);
  });

  it("leaves even a byte-identical Vault.jar the user placed there", () => {
    // The user's own copy of the official, pinned jar: the bytes
    // match the pin, but this tool never deployed it (no marker), so
    // nothing says it is ours to delete.
    const layout = layoutWithVault(Buffer.alloc(0));
    const vault = readFileSync(join(layout.rootDir, "engine", "libs", VAULT_LIBS_JAR));
    writeFileSync(join(layout.pluginsDir, VAULT_SANDBOX_JAR), vault);

    uninstallEngine(layout.rootDir, layout.serverDir);

    expect(existsSync(join(layout.pluginsDir, VAULT_SANDBOX_JAR))).toBe(true);
  });

  it("leaves the test plugin jar when this tool did not deploy it", () => {
    const layout = layoutWithVault(Buffer.alloc(0));
    writeFileSync(join(layout.pluginsDir, TEST_PLUGIN_JAR), "the user's own jar\n");

    uninstallEngine(layout.rootDir, layout.serverDir);

    expect(existsSync(join(layout.pluginsDir, TEST_PLUGIN_JAR))).toBe(true);
  });

  it("leaves Vault.jar when whose it is cannot be told (no pin)", () => {
    const layout = makeLayout(tempDir);
    writeFileSync(join(layout.pluginsDir, VAULT_SANDBOX_JAR), "not verifiable\n");

    uninstallEngine(layout.rootDir, layout.serverDir);

    expect(existsSync(join(layout.pluginsDir, VAULT_SANDBOX_JAR))).toBe(true);
  });

  it("are not needed: a project without them gets none", () => {
    const layout = makeLayout(tempDir);
    installEngine(layout.rootDir, layout.serverDir, { testPlugins: true });
    expect(deployed(layout)).toEqual([]);
  });

  it("are refused when Vault is not the pinned one", () => {
    const layout = layoutWithVault(Buffer.from("changed"));
    expect(() => installEngine(layout.rootDir, layout.serverDir, { testPlugins: true })).toThrow(
      /SHA-512 mismatch/,
    );
    expect(existsSync(join(layout.pluginsDir, "skript-ts.jar"))).toBe(false);
  });
});

describe("installEngine PlaceholderAPI pin", () => {
  let tempDir = "";

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "skript-ts-engine-"));
  });

  afterEach(() => {
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("deploys PlaceholderAPI.jar when the jar matches its pinned SHA-512", () => {
    const layout = makeLayout(tempDir);
    writeFileSync(layout.papiLib, PAPI_JAR_BYTES);
    writeFileSync(layout.papiPin, `${sha512(PAPI_JAR_BYTES)}\n`);

    const result = installEngine(layout.rootDir, layout.serverDir);

    const deployed = join(layout.pluginsDir, PAPI_SANDBOX_JAR);
    expect(existsSync(deployed)).toBe(true);
    expect(readFileSync(deployed).equals(PAPI_JAR_BYTES)).toBe(true);
    expect(result.note).toContain("PlaceholderAPI.jar deployed");
  });

  it("refuses to deploy when the jar does not match the pinned SHA-512", () => {
    const layout = makeLayout(tempDir);
    writeFileSync(layout.papiLib, PAPI_JAR_BYTES);
    writeFileSync(layout.papiPin, `${sha512(Buffer.from("some other jar"))}\n`);

    expect(() => installEngine(layout.rootDir, layout.serverDir)).toThrow(/SHA-512 mismatch/);
    expect(existsSync(join(layout.pluginsDir, PAPI_SANDBOX_JAR))).toBe(false);
    // The pin is checked before the plugin set is touched.
    expect(existsSync(join(layout.pluginsDir, "skript-ts.jar"))).toBe(false);
  });

  it("removes on uninstall only the PlaceholderAPI.jar it deployed", () => {
    const layout = makeLayout(tempDir);
    writeFileSync(layout.papiLib, PAPI_JAR_BYTES);
    writeFileSync(layout.papiPin, `${sha512(PAPI_JAR_BYTES)}\n`);
    installEngine(layout.rootDir, layout.serverDir);
    uninstallEngine(layout.rootDir, layout.serverDir);
    expect(existsSync(join(layout.pluginsDir, PAPI_SANDBOX_JAR))).toBe(false);

    const mine = Buffer.from("the user's own placeholderapi jar\n");
    writeFileSync(join(layout.pluginsDir, PAPI_SANDBOX_JAR), mine);
    uninstallEngine(layout.rootDir, layout.serverDir);
    expect(readFileSync(join(layout.pluginsDir, PAPI_SANDBOX_JAR)).equals(mine)).toBe(true);
  });

  it("refuses to deploy when the pinned checksum file is missing", () => {
    const layout = makeLayout(tempDir);
    writeFileSync(layout.papiLib, PAPI_JAR_BYTES);

    expect(() => installEngine(layout.rootDir, layout.serverDir)).toThrow(
      /pinned checksum file .* is missing/,
    );
    expect(existsSync(join(layout.pluginsDir, PAPI_SANDBOX_JAR))).toBe(false);
  });

  it("still installs the engine without PlaceholderAPI when the jar is absent", () => {
    const layout = makeLayout(tempDir);

    const result = installEngine(layout.rootDir, layout.serverDir);

    expect(existsSync(join(layout.pluginsDir, "skript-ts.jar"))).toBe(true);
    expect(existsSync(join(layout.pluginsDir, PAPI_SANDBOX_JAR))).toBe(false);
    expect(result.note).toContain("placeholder support disabled");
  });
});

describe("engine jar resolution (feedback A3)", () => {
  let tempDir = "";

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "skript-ts-jar-"));
  });

  afterEach(() => {
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("prefers the project's own engine/build jar", () => {
    const layout = makeLayout(tempDir);
    expect(resolveEngineJar(layout.rootDir)).toBe(
      join(layout.rootDir, "engine", "build", "skript-ts.jar"),
    );
  });

  it("lets an explicit --engine-jar path win over the project jar", () => {
    const layout = makeLayout(tempDir);
    const elsewhere = join(tempDir, "elsewhere.jar");
    writeFileSync(elsewhere, Buffer.from("explicit jar\n"));
    expect(resolveEngineJar(layout.rootDir, elsewhere)).toBe(elsewhere);

    const result = installEngine(layout.rootDir, layout.serverDir, { jarPath: elsewhere });
    expect(readFileSync(join(layout.pluginsDir, "skript-ts.jar")).toString()).toBe(
      "explicit jar\n",
    );
    expect(result.note).toContain("skript-ts.jar deployed");
  });

  it("reports the project-conventional path when nothing is built yet", () => {
    const bare = join(tempDir, "bare");
    mkdirSync(bare, { recursive: true });
    // Only meaningful when the package itself has no built jar either;
    // otherwise the package fallback (next test) legitimately wins.
    if (!existsSync(join(packageRootDir(), "engine", "build", "skript-ts.jar"))) {
      expect(resolveEngineJar(bare)).toBe(engineJarPath(bare));
      expect(() => installEngine(bare, join(tempDir, "server"))).toThrow(/engine jar not found/);
    }
  });

  // The submodule flow: a consumer root with no engine/ directory at
  // all still finds the jar built inside the skript-ts package.
  // Skipped on checkouts where the engine was never built.
  it.skipIf(!existsSync(join(packageRootDir(), "engine", "build", "skript-ts.jar")))(
    "falls back to the jar inside the skript-ts package",
    () => {
      const bare = join(tempDir, "consumer");
      const serverDir = join(tempDir, "consumer-server");
      mkdirSync(join(serverDir, "plugins"), { recursive: true });
      const packaged = join(packageRootDir(), "engine", "build", "skript-ts.jar");
      expect(resolveEngineJar(bare)).toBe(packaged);

      installEngine(bare, serverDir);
      expect(
        readFileSync(join(serverDir, "plugins", "skript-ts.jar")).equals(readFileSync(packaged)),
      ).toBe(true);
    },
  );
});

describe("verifyPinnedJar", () => {
  let tempDir = "";

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "skript-ts-pin-"));
  });

  afterEach(() => {
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("accepts a sha512sum-style pin line (digest + file name)", () => {
    const jar = join(tempDir, "lib.jar");
    writeFileSync(jar, PAPI_JAR_BYTES);
    writeFileSync(`${jar}.sha512`, `${sha512(PAPI_JAR_BYTES)}  lib.jar\n`);

    expect(() => verifyPinnedJar(jar)).not.toThrow();
  });

  it("reports expected and actual digests on mismatch", () => {
    const jar = join(tempDir, "lib.jar");
    const wrong = sha512(Buffer.from("not this jar"));
    writeFileSync(jar, PAPI_JAR_BYTES);
    writeFileSync(`${jar}.sha512`, `${wrong}\n`);

    expect(() => verifyPinnedJar(jar)).toThrow(new RegExp(`expected: ${wrong}`));
    expect(() => verifyPinnedJar(jar)).toThrow(new RegExp(`actual:   ${sha512(PAPI_JAR_BYTES)}`));
  });
});

describe("engineFailures", () => {
  it("finds scripts that did not load and steps that failed", () => {
    const lines = [
      "[04:14:18 INFO]: [skript-ts] Loaded 74 script(s), 180 top-level structure(s)",
      "[04:14:18 ERROR]: [skript-ts] Failed to load a.ir.json: root node is not a script",
      "[04:14:18 ERROR]: [skript-ts] skript-ts: AudioFeature.programEnds failed",
      "java.lang.IllegalStateException: end",
      "[04:14:19 ERROR]: [skript-ts] skript-ts: cancelPeriodicals failed",
      "[04:14:20 WARN]: [skript-ts] skript-ts: reload request handling failed: x",
      "[04:14:21 WARN]: [skript-ts] skript-ts: http request failed",
      "[04:14:22 INFO]: <Bot> AudioFeature.programEnds failed",
      "[04:14:23 ERROR]: [skript-ts] skript-ts: my-coins.onScriptsLoaded failed",
      "[04:14:24 WARN]: [skript-ts] skript-ts: could not save variables to /x/variables.json: No space left on device",
      "[04:14:25 ERROR]: [skript-ts] skript-ts: could not load variables from x: bad. It was kept as y",
    ];
    // The words of the engine itself.
    const source = (name: string): string =>
      readFileSync(join(packageRootDir(), `engine/src/main/java/net/krz/skriptts/${name}`), "utf8");
    expect(source("SkriptTsPlugin.java")).toContain('severe("Failed to load "');
    expect(source("Engine.java")).toContain('"skript-ts: " + name + " failed"');
    for (const text of ["save variables to ", "load variables from "]) {
      expect(source("Variables.java")).toContain(`"skript-ts: could not ${text}"`);
    }
    expect(engineFailures(lines)).toEqual([
      "Failed to load a.ir.json: root node is not a script",
      "AudioFeature.programEnds failed",
      "cancelPeriodicals failed",
      "my-coins.onScriptsLoaded failed",
      "could not save variables to /x/variables.json: No space left on device",
      "could not load variables from x: bad. It was kept as y",
    ]);
  });
});
