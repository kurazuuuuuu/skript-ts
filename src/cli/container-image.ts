import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// No imports from other project files, so that a workflow that publishes
// the image can get its tag with plain node, without installing anything.

/** Dockerfile of the verify image, relative to the package root. */
export const VERIFY_DOCKERFILE = "docker/verify/Dockerfile";

/** The package.json fields that decide what `pnpm install` installs. */
const INSTALL_FIELDS = [
  "packageManager",
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "overrides",
  "pnpm",
];

/** Short hash over the given texts, usable in image tags and volume names. */
export function contentHash(texts: readonly string[]): string {
  const hash = createHash("sha256");
  for (const text of texts) hash.update(`${text.length}:${text}`);
  return hash.digest("hex").slice(0, 16);
}

/**
 * Tag of the verify image: a hash of everything that goes into it. The
 * same tag therefore means the same image for every checkout on a
 * machine and for a registry. A release only changes package.json's
 * version, so that field is left out.
 */
export function verifyImageTag(packageRoot: string): string {
  const read = (file: string): string => readFileSync(join(packageRoot, file), "utf8");
  const manifest = JSON.parse(read("package.json")) as Record<string, unknown>;
  return contentHash([
    read(VERIFY_DOCKERFILE),
    read("pnpm-lock.yaml"),
    read("pnpm-workspace.yaml"),
    JSON.stringify(INSTALL_FIELDS.map((field) => manifest[field] ?? null)),
  ]);
}
