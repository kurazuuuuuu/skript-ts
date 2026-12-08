import { CONFIG, type HarnessConfig } from "../config.ts";

export type ChangeStatus = "A" | "M" | "D" | "R" | "C" | "T";

export interface ChangedFile {
  path: string;
  oldPath?: string;
  status?: ChangeStatus;
  added: number;
  deleted: number;
}

export type ExcludeReason = "lockfile" | "binary" | "reference";

export interface ExcludedFile {
  path: string;
  reason: ExcludeReason;
}

export interface Unit {
  name: string;
  files: ChangedFile[];
  lines: number;
}

export type BatchMode = "diff" | "stat";

export interface Batch {
  units: string[];
  files: ChangedFile[];
  lines: number;
  mode: BatchMode;
}

export const LARGE_UNIT_LINES = 3000;

type FileRules = Pick<HarnessConfig, "lockfiles" | "referencePrefixes">;
type UnitRules = Pick<HarnessConfig, "singleUnits" | "nestedUnits">;

function isReference(path: string, rules: FileRules): boolean {
  return rules.referencePrefixes.some((prefix) => path.startsWith(prefix));
}

const BINARY_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
  "avif",
  "gif",
  "ico",
  "bmp",
  "tif",
  "tiff",
  "heic",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "eot",
  "pdf",
  "mp4",
  "webm",
  "mov",
  "mp3",
  "wav",
  "ogg",
  "zip",
  "gz",
  "tgz",
  "tar",
  "7z",
  "wasm",
]);

function basename(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

function extension(path: string): string {
  const name = basename(path);
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase();
}

export function parseNumstat(output: string): ChangedFile[] {
  const tokens = output.split("\0");
  const files: ChangedFile[] = [];
  let i = 0;
  while (i < tokens.length) {
    const head = tokens[i++] ?? "";
    if (head === "") continue;
    const [added = "", deleted = "", path = ""] = head.split("\t");
    const counts = { added: Number(added) || 0, deleted: Number(deleted) || 0 };
    if (path !== "") {
      files.push({ path, ...counts });
      continue;
    }
    const oldPath = tokens[i++] ?? "";
    const newPath = tokens[i++] ?? "";
    files.push({ path: newPath, oldPath, ...counts });
  }
  return files;
}

const STATUSES = new Set<string>(["A", "M", "D", "R", "C", "T"]);

export function parseNameStatus(output: string): Map<string, ChangeStatus> {
  const tokens = output.split("\0");
  const statuses = new Map<string, ChangeStatus>();
  let i = 0;
  while (i < tokens.length) {
    const letter = (tokens[i++] ?? "").charAt(0);
    if (!STATUSES.has(letter)) continue;
    if (letter === "R" || letter === "C") i++;
    const path = tokens[i++] ?? "";
    if (path !== "") statuses.set(path, letter as ChangeStatus);
  }
  return statuses;
}

export function withStatus(
  files: ChangedFile[],
  statuses: Map<string, ChangeStatus>,
): ChangedFile[] {
  return files.map((f) => {
    const status = statuses.get(f.path);
    return status ? { ...f, status } : f;
  });
}

export function describeFile(f: ChangedFile): string {
  const name = f.oldPath ? `${f.oldPath} => ${f.path}` : f.path;
  return `${f.status ?? "?"} ${name} | +${f.added} -${f.deleted}`;
}

export function excludeReason(
  file: ChangedFile,
  rules: FileRules = CONFIG,
): ExcludeReason | undefined {
  if (rules.lockfiles.includes(file.path)) return "lockfile";
  if (
    isReference(file.path, rules) &&
    (file.oldPath === undefined || isReference(file.oldPath, rules))
  )
    return "reference";
  if (BINARY_EXTENSIONS.has(extension(file.path))) return "binary";
  return undefined;
}

export function partitionFiles(
  files: ChangedFile[],
  rules: FileRules = CONFIG,
): {
  included: ChangedFile[];
  excluded: ExcludedFile[];
} {
  const included: ChangedFile[] = [];
  const excluded: ExcludedFile[] = [];
  for (const file of files) {
    const reason = excludeReason(file, rules);
    if (reason) excluded.push({ path: file.path, reason });
    else included.push(file);
  }
  return { included, excluded };
}

export const OTHER_UNIT = "root";

export function unitOf(path: string, rules: UnitRules = CONFIG): string {
  const single = rules.singleUnits.find((p) => path.startsWith(p));
  if (single) return single.slice(0, -1);
  const [top, name, ...rest] = path.split("/");
  if (top && name && rest.length > 0 && rules.nestedUnits.includes(top)) return `${top}/${name}`;
  return OTHER_UNIT;
}

export function groupUnits(files: ChangedFile[], rules: UnitRules = CONFIG): Unit[] {
  const units = new Map<string, Unit>();
  for (const file of files) {
    const name = unitOf(file.path, rules);
    const unit = units.get(name) ?? { name, files: [], lines: 0 };
    unit.files.push(file);
    unit.lines += file.added + file.deleted;
    units.set(name, unit);
  }
  return [...units.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function planBatches(units: Unit[], limit = LARGE_UNIT_LINES): Batch[] {
  const large: Batch[] = [];
  const bins: Batch[] = [];
  const small = units
    .filter((u) => {
      if (u.lines <= limit) return true;
      large.push({ units: [u.name], files: [...u.files], lines: u.lines, mode: "stat" });
      return false;
    })
    .sort((a, b) => b.lines - a.lines || a.name.localeCompare(b.name));
  for (const unit of small) {
    const bin = bins.find((b) => b.lines + unit.lines <= limit);
    if (bin) {
      bin.units.push(unit.name);
      bin.files.push(...unit.files);
      bin.lines += unit.lines;
    } else {
      bins.push({ units: [unit.name], files: [...unit.files], lines: unit.lines, mode: "diff" });
    }
  }
  return [...bins, ...large];
}

export function pathspecs(files: ChangedFile[]): string[] {
  return [...new Set(files.flatMap((f) => (f.oldPath ? [f.oldPath, f.path] : [f.path])))];
}

export function formatStat(files: ChangedFile[]): string {
  return files.map(describeFile).join("\n");
}
