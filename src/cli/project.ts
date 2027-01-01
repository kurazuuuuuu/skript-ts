import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import type { SourceLoc } from "../ast.js";
import { emitIr, emitWithMap, isEngineOnlyScript, type Script } from "../index.js";
import {
  capabilitiesOf,
  emitCapabilityManifest,
  type CapabilityManifest,
} from "../capabilities.js";
import { createdNpcs } from "../addons/npc/created.js";
import { generatePack, type PackManifest } from "../packgen.js";
import { checkPack } from "../packcheck.js";
import {
  allocateCustomModelData,
  allocateFontChars,
  emptyFontCharRegistry,
  emptyRegistry,
  parseFontCharRegistry,
  parseRegistry,
  serializeFontCharRegistry,
  serializeRegistry,
  type CustomModelDataRequest,
  type FontCharRequest,
} from "../packregistry.js";
import { parseResourceId, type PackDef } from "../resourcepack.js";
import {
  findForgottenNpcs,
  findMissingDefinitions,
  formatForgottenNpc,
  formatMissingDefinition,
} from "./missing-definitions.js";
import { typescriptBinPath } from "./toolchain.js";
import { findItemNameIssues, formatItemNameIssue } from "./type-names.js";
import {
  buildCustomItemTable,
  buildFontCharTable,
  resolveCustomItems,
  resolvePackFontChars,
  type ResolvedCustomItem,
} from "../resolve.js";
import type { SourceMapFile } from "../source-map.js";
import { beginPluginApiBuild } from "../plugin-api.js";
import { isWorldDefinition } from "../addons/world/define.js";

export interface BuiltScript {
  /** Path of the .sk file relative to the scripts folder, e.g. "welcome.sk". */
  rel: string;
  /**
   * True for scripts using engine-builtin features (e.g. the MundoSK
   * slice): they have an IR form but no `.sk` form, so skPath / mapPath
   * / map are null and Skript-mode deployment skips them.
   */
  engineOnly: boolean;
  /** Absolute path of the emitted .sk in the output dir (null when engine-only). */
  skPath: string | null;
  /** Absolute path of the source map JSON next to the .sk (null when engine-only). */
  mapPath: string | null;
  map: SourceMapFile | null;
  /** Path of the IR file relative to the engine scripts folder, e.g. "welcome.ir.json". */
  irRel: string;
  /** Absolute path of the emitted IR JSON in the output dir. */
  irPath: string;
}

export interface BuiltPack {
  /** Pack namespace from definePack(). */
  namespace: string;
  /** Absolute path of the generated resource pack .zip in the output dir. */
  zipPath: string;
  /** Absolute path of the pack manifest JSON next to the zip. */
  manifestPath: string;
  manifest: PackManifest;
}

export interface BuildResult {
  scripts: BuiltScript[];
  /** Source files that exported no Script and were skipped. */
  skipped: string[];
  /** Source maps keyed by .sk rel path, for error mapping. */
  maps: Map<string, SourceMapFile>;
  /** Resource packs generated from exported PackDef values (at most one). */
  packs: BuiltPack[];
  /** Non-fatal build warnings for the CLI to print (feedback A7 soft issues). */
  warnings: string[];
  /** Absolute path of the capability manifest written at the output dir root. */
  capabilitiesPath: string;
}

/** File name of the capability manifest (docs/capabilities.md); not an `.ir.json`, so the engine never loads it. */
export const CAPABILITIES_FILE = "skript-ts.capabilities.json";

function isScript(value: unknown): value is Script {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { kind?: unknown }).kind === "script" &&
    Array.isArray((value as { body?: unknown }).body)
  );
}

function isPack(value: unknown): value is PackDef {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { kind?: unknown }).kind === "resourcepack" &&
    typeof (value as { namespace?: unknown }).namespace === "string"
  );
}

function listTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "behavior" || entry === "node_modules") continue;
      out.push(...listTsFiles(full));
    } else if (entry.endsWith(".ts") && !entry.endsWith(".d.ts")) {
      out.push(full);
    }
  }
  return out.sort();
}

function toPosix(p: string): string {
  return p.split(sep).join("/");
}

/** Whether a file is in the folder, which a symbolic link may lead to, and not in an installed package. */
function isInside(dir: string, file: string): boolean {
  return [resolve(dir), realpathSync(dir)].some((folder) => {
    const path = toPosix(relative(folder, resolve(file)));
    return (
      !path.startsWith("../") && !isAbsolute(path) && !path.split("/").includes("node_modules")
    );
  });
}

/**
 * Relativize an issue's captured call site against the project
 * root for readable warnings (the same rule the source-map
 * emission applies); locations outside the root keep their path.
 */
function relativizeIssueLoc<T extends { loc?: SourceLoc }>(issue: T, rootDir: string): T {
  if (issue.loc === undefined) return issue;
  const rel = toPosix(relative(rootDir, resolve(issue.loc.file)));
  if (rel.startsWith("../")) return issue;
  return { ...issue, loc: { ...issue.loc, file: rel } };
}

/**
 * Load every TypeScript script module under srcDir, emit .sk files and
 * source maps into outDir. Convention: one TS file = one .sk file with
 * the same relative path and name; a module must export exactly one
 * Script value (default or named). Files exporting none are skipped.
 */
export async function buildProject(opts: {
  rootDir: string;
  srcDir: string;
  outDir: string;
  ignore: readonly string[];
  onFile?: (relSource: string) => void;
}): Promise<BuildResult> {
  // One build is one round of plugin API declarations: watch
  // rebuilds in this process, and an edited declaration replaces
  // its previous round's (see beginPluginApiBuild).
  beginPluginApiBuild();
  const { rootDir, srcDir, outDir } = opts;
  const scripts: BuiltScript[] = [];
  const skipped: string[] = [];
  const maps = new Map<string, SourceMapFile>();
  const capabilities: CapabilityManifest = { version: 1, scripts: {} };
  const foundPacks: { pack: PackDef; moduleDir: string; relSource: string }[] = [];

  // Pass 1: import every module once, collecting packs and scripts.
  // The pack must be known before any script is emitted, because
  // RP-2 `customItem` references resolve against it (and against
  // the persisted CustomModelData registry) during emission.
  const loaded: { absFile: string; relSource: string; prog: Script | null }[] = [];
  const npcsBefore = createdNpcs.length; // `watch` builds again and again in one process
  for (const absFile of listTsFiles(srcDir)) {
    if (opts.ignore.includes(basename(absFile))) continue;
    const relSource = toPosix(relative(rootDir, absFile));
    opts.onFile?.(relSource);
    const mod = (await import(pathToFileURL(absFile).href)) as Record<string, unknown>;
    for (const value of Object.values(mod)) {
      if (isPack(value)) {
        foundPacks.push({ pack: value, moduleDir: dirname(absFile), relSource });
      }
      if (isWorldDefinition(value)) {
        const key = toPosix(relative(srcDir, absFile));
        capabilities.worlds = {
          ...capabilities.worlds,
          [key]: { engineOnly: true, world: value.world },
        };
      }
    }
    const found = Object.values(mod).filter(isScript);
    if (found.length === 0) {
      skipped.push(relSource);
      loaded.push({ absFile, relSource, prog: null });
      continue;
    }
    if (found.length > 1) {
      throw new Error(
        `${relSource}: exports ${found.length} Script values; exactly one is required (1 TS file = 1 .sk file)`,
      );
    }
    loaded.push({ absFile, relSource, prog: found[0] as Script });
  }

  // Feedback A7: validate literal item type names against the
  // canonical material names while the scripts are in hand. A
  // near miss is a build error (it would fail at server load, or
  // silently do nothing in the engine); anything else is only a
  // warning — it may be a slotted Skript alias (e.g. a potion
  // name) or a newer-version block. Both point at the item()
  // call site when one was captured.
  const warnings: string[] = [];
  for (const entry of loaded) {
    if (entry.prog === null) continue;
    for (const issue of findItemNameIssues(entry.prog)) {
      const message = formatItemNameIssue(entry.relSource, relativizeIssueLoc(issue, rootDir));
      if (issue.hard) throw new Error(message);
      warnings.push(message);
    }
  }

  const programs = loaded.flatMap(({ relSource, prog }) =>
    prog === null ? [] : [{ relSource, prog }],
  );
  for (const missing of findMissingDefinitions(programs)) {
    warnings.push(formatMissingDefinition(relativizeIssueLoc(missing, rootDir)));
  }
  // Only those the project itself makes: a package may offer more than one uses.
  const own = createdNpcs.slice(npcsBefore).filter(({ loc }) => loc && isInside(srcDir, loc.file));
  for (const npc of findForgottenNpcs(
    programs.map(({ prog }) => prog),
    own,
  )) {
    warnings.push(formatForgottenNpc(relativizeIssueLoc(npc, rootDir)));
  }

  // RP-2: allocate CustomModelData numbers for the pack's items
  // (append-only registry, persisted at the project root) and build
  // the custom-item resolution table. With no pack, scripts are
  // still walked against an empty table so a stray customItem
  // reference fails the build instead of emitting unresolved.
  const packSingle = singlePack(foundPacks);
  let customItemTable: ReadonlyMap<string, ResolvedCustomItem> = new Map();
  let fontCharTable: ReadonlyMap<string, string> = new Map();
  let customItemNamespace = "minecraft";
  let packAllocations: ReadonlyMap<string, number> = new Map();
  // The pack as generation sees it: the exported PackDef with its
  // font chars resolved (RP-4). Defaults to the exported packs
  // themselves when there is no single pack to resolve.
  let resolvedPacks = foundPacks;
  if (packSingle !== null) {
    const allocated = allocatePackItems(rootDir, packSingle.pack, packSingle.relSource);
    packAllocations = allocated;
    customItemTable = buildCustomItemTable(packSingle.pack, allocated);
    customItemNamespace = packSingle.pack.namespace;
    // RP-4: allocate font characters (append-only registry,
    // persisted at the project root) after the CMD allocation,
    // resolve the pack's font chars with them, and build the
    // font-char table the script walk resolves fontCharOf
    // against. The resolved pack is what buildPacks generates.
    const fontAllocations = allocatePackFontChars(rootDir, packSingle.pack, packSingle.relSource);
    fontCharTable = buildFontCharTable(packSingle.pack, fontAllocations);
    const resolvedPack = resolvePackFontChars(packSingle.pack, fontAllocations);
    resolvedPacks = foundPacks.map((entry) =>
      entry === packSingle ? { ...entry, pack: resolvedPack } : entry,
    );
  }

  for (const { absFile, relSource, prog: rawProg } of loaded) {
    if (rawProg === null) continue;
    const prog = resolveCustomItems(
      rawProg,
      customItemTable,
      relSource,
      customItemNamespace,
      fontCharTable,
    );
    const relSk = toPosix(relative(srcDir, absFile)).replace(/\.ts$/, ".sk");
    const irRel = relSk.replace(/\.sk$/, ".ir.json");
    const irPath = join(outDir, irRel);
    // The output directory may not exist yet on a fresh clone
    // (the .sk write below already guards its own directory).
    mkdirSync(dirname(irPath), { recursive: true });
    writeFileSync(irPath, emitIr(prog), "utf8");
    capabilities.scripts[irRel] = capabilitiesOf(prog);
    if (isEngineOnlyScript(prog)) {
      // Engine-builtin features have no .sk form: emit IR only. The
      // script still counts as built (the engine load check expects
      // every built script), but Skript deployment skips it.
      scripts.push({
        rel: relSk,
        engineOnly: true,
        skPath: null,
        mapPath: null,
        map: null,
        irRel,
        irPath,
      });
      continue;
    }
    const { code, lines } = emitWithMap(prog);
    // Relativize captured TS call sites against the project root for readable
    // maps/reports; keep the absolute path for sources outside the root.
    const relLines = lines.map((l) => {
      if (l.ts === undefined) return l;
      const rel = toPosix(relative(rootDir, resolve(l.ts.file)));
      return { ...l, ts: { ...l.ts, file: rel.startsWith("../") ? l.ts.file : rel } };
    });
    const map: SourceMapFile = {
      version: 1,
      file: relSk,
      source: relSource,
      lines: relLines,
    };
    const skPath = join(outDir, relSk);
    mkdirSync(dirname(skPath), { recursive: true });
    writeFileSync(skPath, code, "utf8");
    const mapPath = `${skPath}.map.json`;
    writeFileSync(mapPath, JSON.stringify(map, null, 2) + "\n", "utf8");
    scripts.push({ rel: relSk, engineOnly: false, skPath, mapPath, map, irRel, irPath });
    maps.set(relSk, map);
  }
  const capabilitiesPath = join(outDir, CAPABILITIES_FILE);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(capabilitiesPath, emitCapabilityManifest(capabilities), "utf8");
  return {
    scripts,
    skipped,
    maps,
    packs: buildPacks(resolvedPacks, outDir, packAllocations),
    warnings,
    capabilitiesPath,
  };
}

/** The project's single pack, or null. Multiple packs are a build error. */
function singlePack(
  foundPacks: { pack: PackDef; moduleDir: string; relSource: string }[],
): { pack: PackDef; moduleDir: string; relSource: string } | null {
  if (foundPacks.length === 0) return null;
  if (foundPacks.length > 1) {
    const sources = foundPacks.map((f) => f.relSource).join(", ");
    throw new Error(
      `multiple resource packs exported (${sources}); only one pack per project is supported`,
    );
  }
  return foundPacks[0] as { pack: PackDef; moduleDir: string; relSource: string };
}

/** File name of the persisted CustomModelData registry at the project root. */
const REGISTRY_FILE = "resourcepack-registry.json";

/**
 * Allocate CustomModelData numbers for every item of the pack
 * (RP-2). The registry persists name -> number assignments at the
 * project root (`resourcepack-registry.json`): allocations are
 * append-only, a deleted definition's number stays reserved
 * forever, and an explicit number in a definition that collides
 * with any existing assignment is a build error. The registry is
 * written back only when a new allocation happened.
 */
function allocatePackItems(
  rootDir: string,
  pack: PackDef,
  relSource: string,
): ReadonlyMap<string, number> {
  const registryPath = join(rootDir, REGISTRY_FILE);
  let registry = emptyRegistry();
  if (existsSync(registryPath)) {
    try {
      registry = parseRegistry(readFileSync(registryPath, "utf8"));
    } catch (err) {
      throw new Error(
        `${relSource}: cannot use ${REGISTRY_FILE}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  const requests: CustomModelDataRequest[] = pack.items.map((item) => {
    const id = parseResourceId(item.id, pack.namespace);
    return {
      id: `${id.namespace}:${id.path}`,
      ...(item.customModelData !== undefined ? { customModelData: item.customModelData } : {}),
    };
  });
  let result: ReturnType<typeof allocateCustomModelData>;
  try {
    result = allocateCustomModelData(registry, requests);
  } catch (err) {
    throw new Error(`${relSource}: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (result.changed) {
    writeFileSync(registryPath, serializeRegistry(result.registry), "utf8");
  }
  return result.allocations;
}

/** File name of the persisted font character registry at the project root. */
const FONTCHAR_REGISTRY_FILE = "fontchar-registry.json";

/**
 * Allocate font characters for every font char of the pack
 * (RP-4). The registry persists id -> code point assignments at
 * the project root (`fontchar-registry.json`): allocations are
 * append-only, a deleted definition's character stays reserved
 * forever, an explicit char in a definition that collides with
 * any existing assignment is a build error, and a definition
 * without a char auto-allocates the next private-use code point
 * (U+E000..U+F8FF). The registry is written back only when a new
 * allocation happened.
 */
function allocatePackFontChars(
  rootDir: string,
  pack: PackDef,
  relSource: string,
): ReadonlyMap<string, string> {
  const registryPath = join(rootDir, FONTCHAR_REGISTRY_FILE);
  let registry = emptyFontCharRegistry();
  if (existsSync(registryPath)) {
    try {
      registry = parseFontCharRegistry(readFileSync(registryPath, "utf8"));
    } catch (err) {
      throw new Error(
        `${relSource}: cannot use ${FONTCHAR_REGISTRY_FILE}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  // Glyphs first, then font spaces: the spaces draw from the same
  // registry, and keeping the glyph requests in their existing
  // order means a pack that gains spaces keeps every glyph's
  // character exactly as before.
  const requests: FontCharRequest[] = [
    ...pack.fontChars.map((fontChar) => {
      const id = parseResourceId(fontChar.id, pack.namespace);
      return {
        id: `${id.namespace}:${id.path}`,
        ...(fontChar.char !== undefined ? { char: fontChar.char } : {}),
      };
    }),
    ...pack.fontSpaces.map((fontSpace) => {
      const id = parseResourceId(fontSpace.id, pack.namespace);
      return {
        id: `${id.namespace}:${id.path}`,
        ...(fontSpace.char !== undefined ? { char: fontSpace.char } : {}),
      };
    }),
  ];
  let result: ReturnType<typeof allocateFontChars>;
  try {
    result = allocateFontChars(registry, requests);
  } catch (err) {
    throw new Error(`${relSource}: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (result.changed) {
    writeFileSync(registryPath, serializeFontCharRegistry(result.registry), "utf8");
  }
  return result.allocations;
}

/**
 * Generate the project's resource pack (RP-1). At most one PackDef may
 * be exported across the whole source tree — multiple packs are a
 * recorded open question in the design, not silently merged. The zip
 * and its manifest land in the output dir next to the built scripts;
 * distribution (deploying / sending the pack) is a later phase, so
 * nothing here touches the server folders.
 */
function buildPacks(
  foundPacks: { pack: PackDef; moduleDir: string; relSource: string }[],
  outDir: string,
  allocations: ReadonlyMap<string, number>,
): BuiltPack[] {
  if (foundPacks.length === 0) return [];
  if (foundPacks.length > 1) {
    const sources = foundPacks.map((f) => f.relSource).join(", ");
    throw new Error(
      `multiple resource packs exported (${sources}); only one pack per project is supported`,
    );
  }
  const { pack, moduleDir, relSource } = foundPacks[0] as {
    pack: PackDef;
    moduleDir: string;
    relSource: string;
  };
  // PNG texture sources resolve against the defining file's directory.
  const generated = generatePack(
    pack,
    (pngPath) => {
      try {
        return readFileSync(resolve(moduleDir, pngPath));
      } catch {
        throw new Error(
          `${relSource}: cannot read PNG texture file "${pngPath}" ` +
            `(resolved against the defining file's directory)`,
        );
      }
    },
    { customModelData: allocations },
  );
  // RP-5: self-verify the generated pack before it lands anywhere;
  // a pack that fails its own check is a build error.
  const packProblems = checkPack(generated.zip, generated.manifest);
  if (packProblems.length > 0) {
    throw new Error(
      `${relSource}: generated pack "${pack.namespace}" failed self-verification (checkPack):\n` +
        packProblems.map((p) => `  - ${p}`).join("\n"),
    );
  }
  mkdirSync(outDir, { recursive: true });
  const zipPath = join(outDir, generated.manifest.zipFile);
  writeFileSync(zipPath, generated.zip);
  const manifestPath = join(outDir, `${pack.namespace}.resourcepack.json`);
  writeFileSync(manifestPath, JSON.stringify(generated.manifest, null, 2) + "\n", "utf8");
  return [{ namespace: pack.namespace, zipPath, manifestPath, manifest: generated.manifest }];
}

/** Run the project's TypeScript compiler in noEmit mode. */
export function runTypecheck(rootDir: string): { ok: boolean; output: string } {
  // The compiler binary comes from the toolchain resolution
  // (package first, project fallback — feedback A2); only the
  // tsconfig is the project's own.
  const tscBin = typescriptBinPath(rootDir);
  const res = spawnSync(
    process.execPath,
    [tscBin, "--noEmit", "-p", join(rootDir, "tsconfig.json")],
    {
      cwd: rootDir,
      encoding: "utf8",
      timeout: 300_000,
    },
  );
  const output = `${res.stdout ?? ""}${res.stderr ?? ""}`.trim();
  return { ok: res.status === 0, output };
}

const MANIFEST_NAME = ".skript-ts-manifest.json";

/**
 * Copy/write so the destination is never observed half-written: the
 * payload lands in a sibling temp file and is renamed over the
 * target (atomic on the same filesystem). Deploy targets sit in a
 * live server's folders where reload triggers read them back (the
 * engine polls marker files, phase 25), so a torn file must be
 * structurally impossible.
 */
function atomicCopyFileSync(source: string, target: string): void {
  const temp = `${target}.tmp-${process.pid}`;
  try {
    copyFileSync(source, temp);
    renameSync(temp, target);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}

function atomicWriteFileSync(target: string, content: string): void {
  const temp = `${target}.tmp-${process.pid}`;
  try {
    writeFileSync(temp, content, "utf8");
    renameSync(temp, target);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}

/**
 * Copy built .sk files into the server's Skript scripts folder.
 * Files deployed by a previous run but no longer built are removed
 * (tracked through a manifest file in the scripts folder).
 */
export function deployScripts(opts: {
  scripts: readonly BuiltScript[];
  serverScriptsDir: string;
}): { deployed: string[]; removed: string[] } {
  const { serverScriptsDir } = opts;
  mkdirSync(serverScriptsDir, { recursive: true });
  const manifestPath = join(serverScriptsDir, MANIFEST_NAME);
  let previous: string[] = [];
  if (existsSync(manifestPath)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
      if (Array.isArray(parsed))
        previous = parsed.filter((x): x is string => typeof x === "string");
    } catch {
      previous = [];
    }
  }
  // Engine-only scripts have no .sk file: they are excluded from the
  // deployed set (and a stale .sk from an earlier build is removed by
  // the manifest sweep above, since their rel is not in `next`).
  const deployable = opts.scripts.filter((s) => !s.engineOnly);
  const next = deployable.map((s) => s.rel);
  const removed: string[] = [];
  for (const rel of previous) {
    if (!next.includes(rel)) {
      const target = join(serverScriptsDir, rel);
      if (existsSync(target)) {
        rmSync(target);
        removed.push(rel);
      }
    }
  }
  const deployed: string[] = [];
  for (const s of deployable) {
    const target = join(serverScriptsDir, s.rel);
    mkdirSync(dirname(target), { recursive: true });
    atomicCopyFileSync(s.skPath as string, target);
    deployed.push(s.rel);
  }
  atomicWriteFileSync(manifestPath, JSON.stringify(next, null, 2) + "\n");
  return { deployed, removed };
}

const IR_MANIFEST_NAME = ".skript-ts-ir-manifest.json";

/**
 * Copy built IR files into the engine plugin's scripts folder
 * (`plugins/skript-ts/scripts`). Same manifest discipline as
 * deployScripts: files deployed by a previous run but no longer built
 * are removed. The manifest name does not end in `.ir.json`, so the
 * engine never tries to load it as a script.
 */
export function deployEngineScripts(opts: {
  scripts: readonly BuiltScript[];
  engineScriptsDir: string;
}): { deployed: string[]; removed: string[] } {
  const { engineScriptsDir } = opts;
  mkdirSync(engineScriptsDir, { recursive: true });
  const manifestPath = join(engineScriptsDir, IR_MANIFEST_NAME);
  let previous: string[] = [];
  if (existsSync(manifestPath)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
      if (Array.isArray(parsed))
        previous = parsed.filter((x): x is string => typeof x === "string");
    } catch {
      previous = [];
    }
  }
  const next = opts.scripts.map((s) => s.irRel);
  const removed: string[] = [];
  for (const rel of previous) {
    if (!next.includes(rel)) {
      const target = join(engineScriptsDir, rel);
      if (existsSync(target)) {
        rmSync(target);
        removed.push(rel);
      }
    }
  }
  const deployed: string[] = [];
  for (const s of opts.scripts) {
    const target = join(engineScriptsDir, s.irRel);
    mkdirSync(dirname(target), { recursive: true });
    atomicCopyFileSync(s.irPath, target);
    deployed.push(s.irRel);
  }
  atomicWriteFileSync(manifestPath, JSON.stringify(next, null, 2) + "\n");
  return { deployed, removed };
}

const PACKS_MANIFEST_NAME = ".skript-ts-packs-manifest.json";

/**
 * Copy built resource packs into the engine plugin's packs folder
 * (`plugins/skript-ts/packs`, RP-3). Each pack contributes its zip
 * and its `<namespace>.resourcepack.json` manifest; the engine
 * indexes the manifests there at load time (namespace → sha1 /
 * required / zip file) for packSha1(), packRequired() and the R2
 * distribution sample. Same manifest discipline as
 * deployEngineScripts: files deployed by a previous run but no
 * longer built are removed, tracked in a dedicated manifest file
 * so script deployment never sweeps pack files (or vice versa).
 */
export function deployPacks(opts: { packs: readonly BuiltPack[]; enginePacksDir: string }): {
  deployed: string[];
  removed: string[];
} {
  const { enginePacksDir } = opts;
  mkdirSync(enginePacksDir, { recursive: true });
  const manifestPath = join(enginePacksDir, PACKS_MANIFEST_NAME);
  let previous: string[] = [];
  if (existsSync(manifestPath)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
      if (Array.isArray(parsed))
        previous = parsed.filter((x): x is string => typeof x === "string");
    } catch {
      previous = [];
    }
  }
  const files: { source: string; name: string }[] = [];
  for (const pack of opts.packs) {
    files.push({ source: pack.zipPath, name: pack.manifest.zipFile });
    files.push({ source: pack.manifestPath, name: `${pack.namespace}.resourcepack.json` });
  }
  const next = files.map((f) => f.name);
  const removed: string[] = [];
  for (const rel of previous) {
    if (!next.includes(rel)) {
      const target = join(enginePacksDir, rel);
      if (existsSync(target)) {
        rmSync(target);
        removed.push(rel);
      }
    }
  }
  const deployed: string[] = [];
  for (const f of files) {
    const target = join(enginePacksDir, f.name);
    atomicCopyFileSync(f.source, target);
    deployed.push(f.name);
  }
  atomicWriteFileSync(manifestPath, JSON.stringify(next, null, 2) + "\n");
  return { deployed, removed };
}
