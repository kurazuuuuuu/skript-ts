/** Loading the script modules a preview is made from. */
import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import type { Script } from "../ast.js";
import type { PreviewSource } from "./evaluate.js";

function isScript(value: unknown): value is Script {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { kind?: unknown }).kind === "script" &&
    Array.isArray((value as { body?: unknown }).body)
  );
}

/** The .ts files the build would transpile from this folder. */
function scriptFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        return entry.name === "behavior" || entry.name === "node_modules" ? [] : scriptFiles(path);
      }
      return entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts") ? [path] : [];
    })
    .sort();
}

/** Import a script file, or every script below a folder, in the engine's load order. */
export async function loadSources(path: string, rootDir: string): Promise<PreviewSource[]> {
  if (!existsSync(path)) throw new Error(`${path} does not exist`);
  const isFolder = statSync(path).isDirectory();
  // The examples' own emit helper writes files when imported; the build skips it too.
  const files = isFolder
    ? scriptFiles(path).filter((file) => basename(file) !== "to-sk-files.ts")
    : [path];
  const sources: PreviewSource[] = [];
  for (const file of files) {
    const module = (await import(pathToFileURL(file).href)) as Record<string, unknown>;
    const name = relative(rootDir, file).split(sep).join("/");
    const scripts = Object.values(module).filter(isScript);
    if (scripts.length > 1) {
      throw new Error(`${name} exports ${scripts.length} scripts; exactly one is required`);
    }
    if (scripts[0] !== undefined) sources.push({ name, script: scripts[0] });
  }
  if (sources.length === 0) throw new Error(`no script is exported by ${path}`);
  const order = (source: PreviewSource): number => source.script.loadOrder ?? 0;
  return sources.sort((a, b) => order(a) - order(b));
}
