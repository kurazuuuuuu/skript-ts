import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { packageRootDir } from "./toolchain.js";

/**
 * Server plugin-set management for the two verify modes.
 *
 * - Skript mode: `plugins/Skript.jar` present, no `skript-ts.jar`.
 * - Engine mode: `plugins/skript-ts.jar` present (copied from
 *   `engine/build/skript-ts.jar`), and the real Skript plugin renamed
 *   aside so the sandbox runs *without* Skript at all.
 *
 * Both directions are applied deterministically before every verify,
 * so the mode of the previous run never leaks into the next one.
 * Running both engines at once would execute every script twice and
 * make behavior tests meaningless, which is why this is strict.
 */

/** Suffix appended to Skript.jar while engine mode owns the plugins folder. */
export const SKRIPT_DISABLED_SUFFIX = ".skript-ts-disabled";

/**
 * PlaceholderAPI jar (phase 10): the engine's placeholder bridge
 * soft-depends on the PlaceholderAPI plugin, so engine mode deploys
 * the checksum-pinned jar from `engine/libs/` (fetched by
 * `engine/fetch-libs.sh`) next to the engine jar. The pin is
 * re-verified at deploy time (see `verifyPinnedJar`), so a jar
 * whose bits changed after fetching never reaches the sandbox.
 * Skript mode never deploys it, keeping that sandbox's plugin set
 * unchanged. The file name inside the sandbox is fixed so
 * install/uninstall stay exact.
 */
export const PAPI_LIBS_JAR = "PlaceholderAPI-2.12.3.jar";
export const PAPI_SANDBOX_JAR = "PlaceholderAPI.jar";

/**
 * The real Vault, and the plugin that gives it an economy
 * (engine/test-plugin/). Only for this repository's own samples: a
 * project that uses skript-ts gets neither, nor does a server that
 * `watch` deploys to.
 */
export const VAULT_LIBS_JAR = "Vault-1.7.3.jar";
export const VAULT_SANDBOX_JAR = "Vault.jar";
export const TEST_PLUGIN_JAR = "skript-ts-test-plugin.jar";

/**
 * What the engine's log says went wrong, without a line for it
 * elsewhere: a script that did not load, a step (Engine.attempt) that
 * failed while the engine went on, or variables that were not saved
 * or loaded (Variables.java). No test need notice any of it.
 */
export function engineFailures(lines: readonly string[]): string[] {
  const failure =
    /\[skript-ts\] (Failed to load .+|skript-ts: (?:[\w.-]+ failed|could not (?:save|load) variables .+))$/;
  return lines.flatMap((line) => failure.exec(line)?.[1]?.replace(/^skript-ts: /, "") ?? []);
}

export interface PluginSetResult {
  /** Human-readable description of what changed ("" when already in the target state). */
  note: string;
}

/** Built engine jar location, relative to the project root. */
export function engineJarPath(rootDir: string): string {
  return join(rootDir, "engine", "build", "skript-ts.jar");
}

/**
 * The engine directory in effect for a project: the project's own
 * `engine/` when it carries a built jar (the contributor flow,
 * where the project IS skript-ts), otherwise the skript-ts
 * package's `engine/`. The directory is chosen as a unit — jar and
 * pinned libs always come from the same place — which is what lets
 * a consumer project use the CLI from a submodule checkout without
 * bridge-copying the jar into its own root (feedback A3), while a
 * project that builds its own engine keeps full control (including
 * running without the PlaceholderAPI companion).
 */
function pickEngineDir(rootDir: string): string {
  const project = join(rootDir, "engine");
  const packaged = join(packageRootDir(), "engine");
  if (project === packaged) return project;
  if (existsSync(join(project, "build", "skript-ts.jar"))) return project;
  if (existsSync(join(packaged, "build", "skript-ts.jar"))) return packaged;
  return project;
}

/**
 * Which engine jar to deploy. An explicit path (the CLI's
 * --engine-jar) always wins; otherwise the jar from the engine
 * directory in effect. When nothing is built yet, the
 * project-conventional path is returned so the caller's error
 * message names the documented location.
 */
export function resolveEngineJar(rootDir: string, explicit?: string): string {
  if (explicit !== undefined) return explicit;
  return join(pickEngineDir(rootDir), "build", "skript-ts.jar");
}

/** The pinned PlaceholderAPI jar from the engine directory in effect; null when absent. */
export function resolvePapiLib(rootDir: string): string | null {
  const candidate = join(pickEngineDir(rootDir), "libs", PAPI_LIBS_JAR);
  return existsSync(candidate) ? candidate : null;
}

export interface InstallEngineOptions {
  /** Explicit engine jar path (--engine-jar); wins over every default location. */
  jarPath?: string;
  /** Also deploy the plugins that only this repository's samples need, when they are built. */
  testPlugins?: boolean;
}

/**
 * Re-verify a jar in `engine/libs/` against the SHA-512 pinned next
 * to it (`<jar>.sha512`, the same pin `engine/fetch-libs.sh` checks
 * after downloading). Fetching verified the bits once; this catches
 * anything that changed them afterwards — a truncated copy, a
 * manual replacement, the wrong version dropped in — before the
 * jar is deployed into the sandbox. Throws on a missing pin or a
 * mismatch; the pin file holds the bare hex digest (a trailing
 * `sha512sum`-style file name is tolerated).
 */
export function verifyPinnedJar(jarPath: string): void {
  const pinPath = `${jarPath}.sha512`;
  if (!existsSync(pinPath)) {
    throw new Error(
      `cannot deploy ${basename(jarPath)}: pinned checksum file ${pinPath} is missing — restore it with engine/fetch-libs.sh`,
    );
  }
  const expected = readFileSync(pinPath, "utf8").trim().split(/\s+/)[0]?.toLowerCase();
  const actual = createHash("sha512").update(readFileSync(jarPath)).digest("hex");
  if (expected !== actual) {
    throw new Error(
      `SHA-512 mismatch for ${basename(jarPath)} — refusing to deploy an unverified jar\n` +
        `  expected: ${expected}\n` +
        `  actual:   ${actual}\n` +
        `  (pin: ${pinPath}; re-fetch with engine/fetch-libs.sh if the jar is stale)`,
    );
  }
}

/** Put the server into engine mode: install skript-ts.jar, disable Skript.jar. */
export function installEngine(
  rootDir: string,
  serverDir: string,
  opts: InstallEngineOptions = {},
): PluginSetResult {
  const built = resolveEngineJar(rootDir, opts.jarPath);
  if (!existsSync(built)) {
    throw new Error(
      `engine jar not found at ${built} — build it first with engine/build.sh (see README)`,
    );
  }
  // Verify the PlaceholderAPI pin before touching the plugin set,
  // so a bad jar fails the run with the sandbox exactly as it was.
  const papiLib = resolvePapiLib(rootDir);
  if (papiLib !== null) verifyPinnedJar(papiLib);
  const testPlugin = join(rootDir, "engine", "build", TEST_PLUGIN_JAR);
  const vaultLib = join(rootDir, "engine", "libs", VAULT_LIBS_JAR);
  const withTestPlugin = opts.testPlugins === true && existsSync(testPlugin);
  const withVault = withTestPlugin && existsSync(vaultLib);
  if (withVault) verifyPinnedJar(vaultLib);
  const pluginsDir = join(serverDir, "plugins");
  const changes: string[] = [];
  const skriptJar = join(pluginsDir, "Skript.jar");
  const skriptDisabled = skriptJar + SKRIPT_DISABLED_SUFFIX;
  if (existsSync(skriptJar)) {
    if (existsSync(skriptDisabled)) rmSync(skriptDisabled);
    renameSync(skriptJar, skriptDisabled);
    changes.push("Skript.jar disabled");
  }
  copyFileSync(built, join(pluginsDir, "skript-ts.jar"));
  changes.push("skript-ts.jar deployed");
  // What this deploy puts next to the engine jar, recorded in the
  // marker so uninstallEngine can tell our jars from the user's own
  // (see DEPLOYED_MARKER below). Earlier deploys' entries stay until
  // an uninstall processes them.
  const deployed: Record<string, string> = { ...readDeployedMarker(pluginsDir) };
  if (papiLib !== null) {
    copyFileSync(papiLib, join(pluginsDir, PAPI_SANDBOX_JAR));
    deployed[PAPI_SANDBOX_JAR] = sha512Of(papiLib);
    changes.push("PlaceholderAPI.jar deployed");
  } else {
    changes.push("PlaceholderAPI.jar not found in engine/libs; placeholder support disabled");
  }
  if (withTestPlugin) {
    copyFileSync(testPlugin, join(pluginsDir, TEST_PLUGIN_JAR));
    deployed[TEST_PLUGIN_JAR] = sha512Of(testPlugin);
    changes.push(`${TEST_PLUGIN_JAR} deployed`);
  }
  if (withVault) {
    copyFileSync(vaultLib, join(pluginsDir, VAULT_SANDBOX_JAR));
    deployed[VAULT_SANDBOX_JAR] = sha512Of(vaultLib);
    // A test has no business asking a website for a newer Vault.
    mkdirSync(join(pluginsDir, "Vault"), { recursive: true });
    writeFileSync(join(pluginsDir, "Vault", "config.yml"), "update-check: false\n");
    changes.push(`${VAULT_SANDBOX_JAR} deployed`);
  }
  if (Object.keys(deployed).length > 0) {
    writeFileSync(join(pluginsDir, DEPLOYED_MARKER), `${JSON.stringify(deployed, null, 2)}\n`);
  }
  return { note: changes.join(", ") };
}

/**
 * The marker `installEngine` leaves in the plugins folder: which
 * companion jars it deployed there, by SHA-512. `uninstallEngine`
 * removes a companion jar only when this marker records the deploy
 * and the jar's bytes still match what was deployed. A jar the user
 * placed there herself — Vault.jar and PlaceholderAPI.jar are also
 * the upstream file names, and the official bytes are identical to
 * the pinned ones — has no such marker entry for the file as it sits
 * there, so it is kept; the same goes when the marker is missing or
 * unreadable, when nothing can be told. False means "not provably
 * ours"; the caller keeps it.
 */
const DEPLOYED_MARKER = ".skript-ts-deployed.json";

function sha512Of(path: string): string {
  return createHash("sha512").update(readFileSync(path)).digest("hex");
}

/** The companion jars the marker records as deployed, by file name. */
function readDeployedMarker(pluginsDir: string): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(pluginsDir, DEPLOYED_MARKER), "utf8"));
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [name, digest] of Object.entries(parsed)) {
      if (typeof digest === "string") out[name] = digest.toLowerCase();
    }
    return out;
  } catch {
    return {};
  }
}

/** Whether the jar in the server is unchanged since this tool deployed it. */
function isDeployedJar(pluginsDir: string, marker: Record<string, string>, name: string): boolean {
  const digest = marker[name];
  if (digest === undefined) return false;
  try {
    return sha512Of(join(pluginsDir, name)) === digest;
  } catch {
    return false;
  }
}

/** Put the server back into Skript mode: remove skript-ts.jar, restore Skript.jar. */
export function uninstallEngine(rootDir: string, serverDir: string): PluginSetResult {
  void rootDir;
  const pluginsDir = join(serverDir, "plugins");
  const changes: string[] = [];
  const engineJar = join(pluginsDir, "skript-ts.jar");
  if (existsSync(engineJar)) {
    rmSync(engineJar);
    changes.push("skript-ts.jar removed");
  }
  // The companion jars are removed only when they are provably the
  // ones installEngine deployed into this folder and are unchanged
  // since (see DEPLOYED_MARKER above); a jar the user placed there
  // herself is never touched.
  const marker = readDeployedMarker(pluginsDir);
  for (const name of [PAPI_SANDBOX_JAR, VAULT_SANDBOX_JAR, TEST_PLUGIN_JAR]) {
    if (!existsSync(join(pluginsDir, name))) continue;
    if (!isDeployedJar(pluginsDir, marker, name)) {
      changes.push(`${name} kept (not a jar skript-ts deployed)`);
      continue;
    }
    rmSync(join(pluginsDir, name));
    changes.push(`${name} removed`);
  }
  // The marker has been processed either way; a later deploy writes
  // a fresh one.
  rmSync(join(pluginsDir, DEPLOYED_MARKER), { force: true });
  const skriptJar = join(pluginsDir, "Skript.jar");
  const skriptDisabled = skriptJar + SKRIPT_DISABLED_SUFFIX;
  if (!existsSync(skriptJar) && existsSync(skriptDisabled)) {
    renameSync(skriptDisabled, skriptJar);
    changes.push("Skript.jar restored");
  }
  return { note: changes.join(", ") };
}
