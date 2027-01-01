import type { SourceLoc } from "../ast.js";
import { ENTITY_NAMES, ENTITY_TYPE_TEXTS } from "./entity-names.js";
import { MATERIAL_NAMES } from "./material-names.js";

/**
 * An item/block name problem found while validating a Script
 * value.
 *
 * `hard` issues are near misses of a canonical material name
 * (`suggestions` carries the nearest ones, spaced lowercase,
 * closest first) in a plain item() name, and fail the build.
 * The rest are warnings: a near miss in give() or behind a
 * leading amount (Skript itself takes plurals such as
 * "3 diamonds" there, so an error could reject a working
 * script), a
 * name the list does not know at all may be a Skript alias or a
 * newer-version block, and `amount` marks a known name written
 * with a leading amount ("3 stone"), which Skript resolves but
 * the engine does not. `entity` marks the name of an entity type,
 * which means the kind only in some places, in one of those places;
 * where an item is needed it is a wrong name like any other. `loc` is the item() (or give()) call site
 * when the builder captured one.
 */
export interface ItemNameIssue {
  name: string;
  suggestions: string[];
  hard: boolean;
  amount?: true;
  /** The name is that of an entity type, not of an item. */
  entity?: true;
  /** The name was written in give(), which takes the amount as an argument. */
  give?: true;
  loc?: SourceLoc;
}

/**
 * Canonical names in the spaced lowercase form scripts write
 * ("stone bricks"), derived from MATERIAL_NAMES.
 */
const CANONICAL_NAMES: readonly string[] = MATERIAL_NAMES.map((name) =>
  name.toLowerCase().replace(/_/g, " "),
);
/** A leading amount in a written name ("3 stone"). */
const LEADING_AMOUNT = /^\s*\d+\s+/;

/**
 * The nodes that take any value, so that an item() in them may mean
 * an entity type: comparisons, messages, and whatever keeps a value or
 * hands it on. Everywhere else an item() is an item.
 */
const ANY_VALUE: ReadonlySet<string> = new Set([
  "addVar",
  "broadcast",
  "callStmt",
  "contains",
  "equals",
  "extCond",
  "extExpr",
  "extStmt",
  "format",
  "functionCall",
  "listAdd",
  "listRemove",
  "notEquals",
  "removeVar",
  "return",
  "send",
  "sendActionBar",
  "sendTitle",
  "setVar",
]);

const CANONICAL_NAME_SET: ReadonlySet<string> = new Set(CANONICAL_NAMES);

/**
 * Recursively walks a Script value structurally, looking for item
 * name literals: `{ kind: "item", name: "..." }` expression nodes
 * and `{ kind: "give", itemName: "..." }` statements. The walk is
 * structural: it does not rely on a particular script shape, so
 * any such node nested in objects or arrays is considered.
 *
 * Known-name decision: the written name is normalized (trimmed,
 * a leading amount dropped, a `minecraft:` namespace dropped,
 * underscores treated as spaces, case folded, whitespace
 * collapsed) and compared against the canonical spaced names.
 * A known name with a leading amount is reported as a warning.
 * One issue is reported per distinct normalized name (item()
 * and give() apart, as their severity differs), keeping the
 * first occurrence's written form and location.
 */
export function findItemNameIssues(root: unknown): ItemNameIssue[] {
  const found = collectItemNames(root);
  const issues: ItemNameIssue[] = [];

  for (const entry of found) {
    const lookup = normalizeItemName(entry.name);
    const amount = LEADING_AMOUNT.test(entry.name);
    const known = CANONICAL_NAME_SET.has(lookup);
    if (known && !amount) {
      continue;
    }
    const suggestions = known ? [] : suggestMaterialNames(lookup);
    const entity = entry.anyValue && !known && !amount && ENTITY_NAMES.has(lookup);
    issues.push({
      name: entry.name,
      suggestions,
      hard: suggestions.length > 0 && !entry.give && !amount && !entity,
      ...(entity ? { entity: true as const } : {}),
      ...(known ? { amount: true as const } : {}),
      ...(entry.give ? { give: true as const } : {}),
      ...(entry.loc !== undefined ? { loc: entry.loc } : {}),
    });
  }

  return issues;
}

/**
 * Formats an item name issue for CLI output. The location is the
 * captured TypeScript call site when present, else the source
 * file the issue was found in.
 */
export function formatItemNameIssue(relSource: string, issue: ItemNameIssue): string {
  const where =
    issue.loc !== undefined ? `${issue.loc.file}:${issue.loc.line}:${issue.loc.column}` : relSource;
  if (issue.entity) {
    const lookup = normalizeItemName(issue.name);
    const text = ENTITY_TYPE_TEXTS.get(lookup) ?? lookup;
    return `${where}: warning: "${issue.name}" is an entity type, not an item: in a command and in some events Skript reads it as an entity of the event, and the comparison is never true — compare as text, which works everywhere: equals(fmt(typeOf(entity)), str("${text}"))`;
  }
  if (issue.suggestions.length > 0) {
    const suggestions = issue.suggestions.map((suggestion) => `"${suggestion}"`).join(", ");
    return `${where}: ${issue.hard ? "" : "warning: "}unknown item/block name "${issue.name}" — did you mean ${suggestions}?`;
  }
  if (issue.amount) {
    return `${where}: warning: item name "${issue.name}" carries a leading amount, which Skript resolves but the engine does not — ${issue.give ? "pass the amount as give()'s third argument" : "use withAmount()"} instead`;
  }
  return `${where}: warning: unknown item/block name "${issue.name}" (not a known material name; it may be a Skript alias or a newer-version name — Skript may resolve it, the engine resolves canonical material names only)`;
}

interface CollectedItemName {
  name: string;
  /** Written in give() rather than item(). */
  give: boolean;
  /** An item() in one of the ANY_VALUE nodes. */
  anyValue: boolean;
  loc?: SourceLoc;
}

function collectItemNames(root: unknown): CollectedItemName[] {
  const names: CollectedItemName[] = [];
  const seenKeys = new Set<string>();
  // A value may be used twice, once where an entity type may stand and once where not.
  const visited = { any: new WeakSet<object>(), item: new WeakSet<object>() };

  /** `parent` is the kind of the node that the value is in. */
  const visit = (value: unknown, parent?: string): void => {
    if (typeof value !== "object" || value === null) {
      return;
    }
    const mayBeEntity = parent !== undefined && ANY_VALUE.has(parent);
    const seen = mayBeEntity ? visited.any : visited.item;
    if (seen.has(value)) {
      return;
    }
    seen.add(value);

    if (Array.isArray(value)) {
      for (const entry of value) {
        visit(entry, parent);
      }
      return;
    }

    const record = value as Record<string, unknown>;
    const written =
      record.kind === "item" && typeof record.name === "string"
        ? record.name
        : record.kind === "give" && typeof record.itemName === "string"
          ? record.itemName
          : undefined;
    if (written !== undefined) {
      const give = record.kind === "give";
      const anyValue = !give && mayBeEntity;
      const key = `${give ? "give:" : ""}${anyValue ? "any:" : ""}${LEADING_AMOUNT.test(written) ? "amount:" : ""}${normalizeItemName(written)}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        const loc = asSourceLoc(record.loc);
        names.push({ name: written, give, anyValue, ...(loc !== undefined ? { loc } : {}) });
      }
    }

    // orElse gives one of its two values to where it stands.
    const passesOn = record.kind === "otherwise" || typeof record.kind !== "string";
    const kind = passesOn ? parent : (record.kind as string);
    for (const child of Object.values(record)) {
      visit(child, kind);
    }
  };

  visit(root);
  return names;
}

function asSourceLoc(value: unknown): SourceLoc | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const record = value as Record<string, unknown>;
  if (
    typeof record.file === "string" &&
    typeof record.line === "number" &&
    typeof record.column === "number"
  ) {
    return { file: record.file, line: record.line, column: record.column };
  }
  return undefined;
}

/**
 * The lookup form of a written name: trimmed, a leading amount
 * ("3 stone") dropped, a `minecraft:` namespace dropped,
 * underscores as spaces, case folded, whitespace collapsed.
 * Applied identically to written names and (via CANONICAL_NAMES)
 * to the canonical list, so those spellings compare equal. The
 * amount form is still reported as a warning (see `amount`).
 */
function normalizeItemName(name: string): string {
  let normalized = name.trim().toLowerCase();
  normalized = normalized.replace(LEADING_AMOUNT, "");
  if (normalized.startsWith("minecraft:")) {
    normalized = normalized.slice("minecraft:".length);
  }
  return normalized.replace(/_/g, " ").replace(/\s+/g, " ").trim();
}

function suggestMaterialNames(lookup: string): string[] {
  const candidates: { distance: number; name: string }[] = [];

  for (const canonicalName of CANONICAL_NAMES) {
    const distance = levenshtein(lookup, canonicalName);
    if (distance <= 2) {
      candidates.push({ distance, name: canonicalName });
    }
  }

  candidates.sort((left, right) => {
    if (left.distance !== right.distance) {
      return left.distance - right.distance;
    }
    return left.name < right.name ? -1 : left.name > right.name ? 1 : 0;
  });

  return candidates.slice(0, 3).map((candidate) => candidate.name);
}

/**
 * Damerau-Levenshtein distance (optimal string alignment): an
 * adjacent transposition counts as one edit, so the classic
 * two-letters-swapped typo ("stnoe") ranks its intended name
 * ("stone", distance 1) ahead of merely close spellings.
 */
function levenshtein(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  if (left.length === 0) {
    return right.length;
  }
  if (right.length === 0) {
    return left.length;
  }

  const rows = left.length + 1;
  const cols = right.length + 1;
  const dist: number[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => 0),
  );
  for (let i = 0; i < rows; i += 1) (dist[i] as number[])[0] = i;
  for (let j = 0; j < cols; j += 1) (dist[0] as number[])[j] = j;

  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const substitutionCost = left.charAt(i - 1) === right.charAt(j - 1) ? 0 : 1;
      const cell = Math.min(
        ((dist[i - 1] as number[])[j] as number) + 1,
        ((dist[i] as number[])[j - 1] as number) + 1,
        ((dist[i - 1] as number[])[j - 1] as number) + substitutionCost,
      );
      (dist[i] as number[])[j] = cell;
      if (
        i > 1 &&
        j > 1 &&
        left.charAt(i - 1) === right.charAt(j - 2) &&
        left.charAt(i - 2) === right.charAt(j - 1)
      ) {
        (dist[i] as number[])[j] = Math.min(cell, ((dist[i - 2] as number[])[j - 2] as number) + 1);
      }
    }
  }

  return (dist[left.length] as number[])[right.length] ?? 0;
}
